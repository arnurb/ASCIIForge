"""Train a PPO baseline on one Natyalipi game and log a reproducible learning curve.

    python rl/benchmarks/train_ppo.py --game volley --seed 0 --timesteps 1000000

Writes <out>/<game>/ppo_seed<seed>.csv with one row per evaluation, and a
.json with the config, versions and wall time. Evaluation uses held-out game
seeds (never seen in training) and the deterministic (greedy) policy.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import platform
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import gymnasium  # noqa: E402
import stable_baselines3  # noqa: E402
import torch  # noqa: E402
from stable_baselines3 import PPO  # noqa: E402
from stable_baselines3.common.callbacks import BaseCallback  # noqa: E402
from stable_baselines3.common.utils import set_random_seed  # noqa: E402
from stable_baselines3.common.vec_env import VecNormalize  # noqa: E402

from natyalipi_rl.bridge import AUTOPILOT  # noqa: E402
from natyalipi_rl.vec_env import NatyalipiVecEnv  # noqa: E402

# Atari-style PPO settings (CleanRL / RL Zoo defaults) sized for small MLP
# inputs. Same for both games apart from reward scaling.
PPO_KW = dict(
    n_steps=128,
    batch_size=256,
    n_epochs=4,
    learning_rate=2.5e-4,
    gamma=0.99,
    gae_lambda=0.95,
    clip_range=0.1,
    ent_coef=0.01,
    vf_coef=0.5,
    max_grad_norm=0.5,
    policy_kwargs=dict(net_arch=dict(pi=[64, 64], vf=[64, 64])),
)
GAME_CFG = {
    # Rewards are +1/-1 per point: already well scaled.
    "volley": dict(norm_reward=False),
    # Rewards are brick points (5 to 50+ per hit): normalise for the value loss.
    "bricksmith": dict(norm_reward=True),
    "bricksmith-v0": dict(norm_reward=True),
}
N_ENVS = 16
MAX_STEPS = 10_000
EVAL_EPISODES = 16
EVAL_SEED = 1_000_000  # Game seeds from here on are never used in training.


def evaluate(policy_fn, game: str, episodes: int = EVAL_EPISODES, seed: int = EVAL_SEED):
    """Play one episode in each of `episodes` copies; return (returns, scores, lengths)."""
    env = NatyalipiVecEnv(game, n_envs=episodes, max_steps=MAX_STEPS, seed=seed)
    obs = env.reset()
    done = np.zeros(episodes, dtype=bool)
    ret = np.zeros(episodes)
    score = np.zeros(episodes)
    length = np.zeros(episodes, dtype=int)
    while not done.all():
        obs, _, dones, infos = env.step(policy_fn(obs))
        for i in np.flatnonzero(dones & ~done):
            ep = infos[i]["episode"]
            ret[i], score[i], length[i] = ep["r"], ep["score"], ep["l"]
            done[i] = True
    env.close()
    return ret, score, length


class EvalLog(BaseCallback):
    def __init__(self, game: str, every: int, path: Path):
        super().__init__()
        self.game, self.every, self.path = game, every, path
        self.next = 0
        self.t0 = time.time()
        self.rows: list[dict] = []

    def _on_training_start(self):
        self.t0 = time.time()
        self._eval()

    def _on_step(self) -> bool:
        if self.num_timesteps >= self.next:
            self._eval()
        return True

    def _on_training_end(self):
        self._eval(force=True)

    def _eval(self, force: bool = False):
        if not force and self.rows and self.rows[-1]["timesteps"] == self.num_timesteps:
            return
        wall = time.time() - self.t0
        ret, score, length = evaluate(lambda o: self.model.predict(o, deterministic=True)[0], self.game)
        train = [ep["r"] for ep in self.model.ep_info_buffer] if self.model.ep_info_buffer else []
        row = dict(
            timesteps=self.num_timesteps,
            wall_s=round(wall, 1),
            eval_return_mean=float(ret.mean()),
            eval_return_std=float(ret.std()),
            eval_score_mean=float(score.mean()),
            eval_length_mean=float(length.mean()),
            train_return_mean=float(np.mean(train)) if train else float("nan"),
        )
        self.rows.append(row)
        with self.path.open("w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(row))
            w.writeheader()
            w.writerows(self.rows)
        print(f"[{self.game} seed] t={row['timesteps']:>8} wall={wall:7.0f}s eval={row['eval_return_mean']:8.2f} score={row['eval_score_mean']:8.1f}", flush=True)
        self.next = (self.num_timesteps // self.every + 1) * self.every


def git_commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        return "unknown"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--game", choices=list(GAME_CFG), required=True)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--timesteps", type=int, default=1_000_000)
    ap.add_argument("--eval-every", type=int, default=50_000)
    ap.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "results")
    ap.add_argument("--threads", type=int, default=1)
    args = ap.parse_args()

    torch.set_num_threads(args.threads)
    set_random_seed(args.seed)
    out = args.out / args.game
    out.mkdir(parents=True, exist_ok=True)

    env = NatyalipiVecEnv(args.game, n_envs=N_ENVS, max_steps=MAX_STEPS, seed=args.seed)
    if GAME_CFG[args.game]["norm_reward"]:
        env = VecNormalize(env, norm_obs=False, norm_reward=True, gamma=PPO_KW["gamma"])
    model = PPO("MlpPolicy", env, seed=args.seed, verbose=0, device="cpu", **PPO_KW)
    cb = EvalLog(args.game, args.eval_every, out / f"ppo_seed{args.seed}.csv")
    t0 = time.time()
    model.learn(total_timesteps=args.timesteps, callback=cb)
    wall = time.time() - t0
    model.save(out / f"ppo_seed{args.seed}.zip")

    meta = dict(
        game=args.game,
        seed=args.seed,
        timesteps=args.timesteps,
        n_envs=N_ENVS,
        frameskip=4,
        max_steps=MAX_STEPS,
        eval_episodes=EVAL_EPISODES,
        eval_seed=EVAL_SEED,
        ppo=PPO_KW,
        game_cfg=GAME_CFG[args.game],
        wall_s=round(wall, 1),
        steps_per_s=round(args.timesteps / wall),
        torch_threads=args.threads,
        versions=dict(
            python=platform.python_version(),
            torch=torch.__version__,
            sb3=stable_baselines3.__version__,
            gymnasium=gymnasium.__version__,
            numpy=np.__version__,
            node=subprocess.check_output(["node", "--version"], text=True).strip(),
        ),
        machine=dict(cpu=platform.processor() or platform.machine(), cores=os.cpu_count()),
        commit=git_commit(),
    )
    (out / f"ppo_seed{args.seed}.json").write_text(json.dumps(meta, indent=2))
    env.close()


def baselines(out: Path):
    """Random and built-in-CPU reference scores on the final-eval held-out seeds."""
    rows = []
    rng = np.random.default_rng(0)
    for game in GAME_CFG:
        n_actions = NatyalipiVecEnv(game, n_envs=1).action_space.n
        for name, fn in [
            ("random", lambda o, n=n_actions: rng.integers(0, n, len(o))),
            ("builtin_cpu", lambda o: np.full(len(o), AUTOPILOT)),
        ]:
            # Same 100 held-out episodes as final_eval.py.
            ret, score, length = evaluate(fn, game, episodes=100, seed=2_000_000)
            rows.append(dict(game=game, policy=name, episodes=100, return_mean=float(ret.mean()), return_std=float(ret.std()),
                             score_mean=float(score.mean()), length_mean=float(length.mean())))
            print(rows[-1], flush=True)
    out.mkdir(parents=True, exist_ok=True)
    (out / "baselines.json").write_text(json.dumps(rows, indent=2))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "baselines":
        baselines(Path(__file__).resolve().parent / "results")
    else:
        main()
