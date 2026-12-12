"""Re-evaluate each trained model on 100 held-out episodes (tighter final numbers).

    python rl/benchmarks/final_eval.py
"""

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from stable_baselines3 import PPO  # noqa: E402
from train_ppo import evaluate  # noqa: E402

RESULTS = Path(__file__).resolve().parent / "results"
EPISODES = 100
SEED = 2_000_000  # disjoint from training seeds and the learning-curve eval seeds

rows = []
for game in ("volley", "bricksmith", "bricksmith-v0"):
    for zip_path in sorted((RESULTS / game).glob("ppo_seed*.zip")):
        model = PPO.load(zip_path, device="cpu")
        ret, score, length = evaluate(lambda o: model.predict(o, deterministic=True)[0], game, EPISODES, SEED)
        row = dict(game=game, seed=int(zip_path.stem.removeprefix("ppo_seed")), episodes=EPISODES,
                   return_mean=float(ret.mean()), return_std=float(ret.std()),
                   win_rate=float((ret > 0).mean()) if game == "volley" else None,
                   truncated_rate=float((length >= 10_000).mean()), length_mean=float(length.mean()))
        rows.append(row)
        print(row, flush=True)
(RESULTS / "final_eval.json").write_text(json.dumps(rows, indent=2))
