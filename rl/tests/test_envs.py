"""Contract tests for the Natyalipi Gymnasium environments.

Run from the repo root after `npm run rl:build`:  python -m pytest rl/tests
"""

import sys
from pathlib import Path

import gymnasium as gym
import numpy as np
import pytest
from gymnasium.utils.env_checker import check_env

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import natyalipi_rl  # noqa: E402,F401
from natyalipi_rl import AUTOPILOT, GAMES, Runner  # noqa: E402

ENV_IDS = [env_id for env_id, _ in GAMES.values()]


@pytest.mark.parametrize("env_id", ENV_IDS)
def test_passes_gymnasium_env_checker(env_id):
    env = gym.make(env_id)
    check_env(env.unwrapped, skip_render_check=True)
    env.close()


@pytest.mark.parametrize("env_id", ENV_IDS)
def test_same_seed_same_trajectory(env_id):
    def rollout(seed):
        env = gym.make(env_id)
        obs, _ = env.reset(seed=seed)
        rng = np.random.default_rng(seed)
        out = [obs]
        for _ in range(300):
            obs, r, term, trunc, _ = env.step(int(rng.integers(env.action_space.n)))
            out.append(np.append(obs, r))
            if term or trunc:
                break
        env.close()
        return np.concatenate(out)

    np.testing.assert_array_equal(rollout(7), rollout(7))
    assert not np.array_equal(rollout(7), rollout(8))


@pytest.mark.parametrize("game", list(GAMES))
def test_runner_batches_and_autoresets(game):
    runner = Runner(game, n=4, frameskip=4, max_steps=50)
    obs = runner.reset_all([1, 2, 3, 4])
    assert obs.shape == (4, runner.d)
    for t in range(50):
        r = runner.step([0, 0, 0, 0])
    # Every copy hits the 50-step limit together and reports it.
    assert r.truncated.all() or r.terminated.any()
    assert (r.ep_length[r.truncated] == 50).all()
    runner.close()


def test_volley_point_rewards_and_episode_end():
    env = gym.make("Natyalipi/Volley-v0")
    env.reset(seed=0)
    total, rewards = 0.0, set()
    for _ in range(10_000):
        _, r, term, trunc, info = env.step(0)  # stand still: the CPU wins 7-0
        total += r
        rewards.add(r)
        if term:
            break
    assert term and total == -7 and info["score"] == -7
    assert rewards <= {0.0, -1.0, 1.0}
    env.close()


def test_builtin_cpu_beats_random_on_bricksmith():
    runner = Runner("bricksmith", n=2, frameskip=4, max_steps=2000)
    runner.reset_all([5, 5])
    rng = np.random.default_rng(0)
    first = [None, None]
    while None in first:
        r = runner.step([AUTOPILOT, int(rng.integers(4))])
        for i in np.flatnonzero(r.terminated | r.truncated):
            if first[i] is None:
                first[i] = r.ep_return[i]
    assert first[0] > 5 * first[1]
    runner.close()


def test_sb3_vec_env_contract():
    pytest.importorskip("stable_baselines3")
    from stable_baselines3.common.env_checker import check_env as sb3_check  # noqa: F401
    from stable_baselines3.common.vec_env import VecEnv

    from natyalipi_rl.vec_env import NatyalipiVecEnv

    env = NatyalipiVecEnv("volley", n_envs=3, max_steps=20)
    assert isinstance(env, VecEnv)
    env.seed(3)
    a = env.reset()
    env.seed(3)
    b = env.reset()
    np.testing.assert_array_equal(a, b)
    for _ in range(20):
        obs, rew, dones, infos = env.step(np.zeros(3, dtype=int))
    assert dones.all()
    assert all("terminal_observation" in i and "episode" in i for i in infos)
    env.close()


def test_bricksmith_v1_never_stalls_but_v0_can():
    # Standing still: v1 serves on its own and the episode ends; v0 waits forever.
    for game, ends in (("bricksmith", True), ("bricksmith-v0", False)):
        runner = Runner(game, n=1, frameskip=4, max_steps=5000)
        runner.reset_all([3])
        for _ in range(5000):
            r = runner.step([0])
            if r.terminated[0] or r.truncated[0]:
                break
        assert bool(r.terminated[0]) is ends, game
        runner.close()


@pytest.mark.parametrize("game", ["volley", "bricksmith"])
def test_replay_round_trip(tmp_path, game):
    from natyalipi_rl.replay import load, record_episode, save, verify

    rng = np.random.default_rng(1)
    rep = record_episode(lambda o: int(rng.integers(3)), game, seed=42, max_steps=400,
                         extras=lambda o: {"x": float(o[0])}, meta={"policy": "random"})
    assert rep["length"] == len(rep["actions"]) == len(rep["extras"]["x"])
    path = save(rep, tmp_path / "r.json")
    back = load(path)
    assert back == rep
    assert verify(back)
    assert not verify(dict(back, total_reward=back["total_reward"] + 1))


def test_record_replay_wrapper(tmp_path):
    from natyalipi_rl.replay import RecordReplay, load, verify

    env = RecordReplay(gym.make("Natyalipi/Volley-v0", max_episode_steps=300), tmp_path)
    env.reset(seed=5)
    done = False
    while not done:
        _, _, term, trunc, _ = env.step(env.action_space.sample())
        done = term or trunc
    rep = load(env.last_path)
    assert rep["env_id"] == "Natyalipi/Volley-v0" and rep["length"] <= 300
    assert verify(rep)
