"""Record the sample replays shown on the site's replay viewer (examples/replay.html).

    python rl/benchmarks/record_replays.py

For each trained run listed below, plays one held-out episode with the saved
model, stores the policy's action probabilities and value estimate per step,
checks the replay reproduces, and writes it to public/replays/.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from stable_baselines3 import PPO  # noqa: E402

from natyalipi_rl import GAMES  # noqa: E402
from natyalipi_rl.replay import record_sb3, save, verify  # noqa: E402

OUT = HERE.parents[1] / "public" / "replays"
RESULTS = HERE / "results"
SEED = 3_000_000  # never used in training or the benchmark evals

# (file, title, results folder / game, training seed, pick)
# pick "typical": the first episode; "stall": the first episode that hits the step limit.
SAMPLES = [
    ("volley-ppo.json", "Volley · PPO agent (left) vs built-in CPU", "volley", 0, "typical"),
    ("bricksmith-v1-ppo.json", "Bricksmith v1 · PPO agent, 10M steps", "bricksmith", None, "typical"),
    ("bricksmith-v0-stall.json", "Bricksmith v0 · PPO agent that learned to stall", "bricksmith-v0", 1, "stall"),
]


def best_seed(game: str) -> int:
    """Training seed with the highest final eval return."""
    best, best_ret = 0, float("-inf")
    for meta in (RESULTS / game).glob("ppo_seed*.csv"):
        last = meta.read_text().strip().splitlines()[-1].split(",")
        if float(last[2]) > best_ret:
            best, best_ret = int(meta.stem.removeprefix("ppo_seed")), float(last[2])
    return best


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    for file, title, game, seed, pick in SAMPLES:
        model_path = RESULTS / game / f"ppo_seed{best_seed(game) if seed is None else seed}.zip"
        if not model_path.exists():
            print(f"skip {file}: no model at {model_path}")
            continue
        model = PPO.load(model_path, device="cpu")
        meta_json = json.loads(model_path.with_suffix(".json").read_text())
        for ep_seed in range(SEED, SEED + 200):
            rep = record_sb3(
                model,
                game,
                ep_seed,
                max_steps=10_000,
                meta={
                    "policy": "PPO (Stable-Baselines3, greedy)",
                    "run": f"{GAMES[game][0]} training seed {meta_json['seed']}",
                    "timesteps": meta_json["timesteps"],
                },
            )
            if pick == "typical" or rep["truncated"]:
                break
        assert verify(rep), f"{file} does not reproduce"
        save(rep, OUT / file)
        index.append({"file": file, "title": title})
        print(f"{file}: seed {rep['seed']}, {rep['length']} steps, return {rep['total_reward']}, truncated {rep['truncated']}")
    (OUT / "index.json").write_text(json.dumps(index, indent=2) + "\n")


if __name__ == "__main__":
    main()
