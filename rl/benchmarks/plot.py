"""Plot learning curves and write a summary table from train_ppo.py results.

    python rl/benchmarks/plot.py
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

RESULTS = Path(__file__).resolve().parent / "results"
TITLES = {"volley": "Volley (vs built-in CPU, first to 7)", "bricksmith": "Bricksmith (5 levels, 3 lives)"}
YLABEL = {"volley": "Eval return (points won − lost)", "bricksmith": "Eval return (game score)"}
PPO = "#257de0"
INK, MUTED, GRID = "#191919", "#666666", "#e6e6e6"


def load(game: str):
    runs = []
    for csv in sorted((RESULTS / game).glob("ppo_seed*.csv")):
        df = pd.read_csv(csv)
        meta_path = csv.with_suffix(".json")
        meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        runs.append((int(csv.stem.removeprefix("ppo_seed")), df, meta))
    return runs


def main():
    baselines = json.loads((RESULTS / "baselines.json").read_text())
    games = [g for g in TITLES if (RESULTS / g).exists()]
    fig, axes = plt.subplots(1, len(games), figsize=(6.4 * len(games), 4.2), dpi=150)
    axes = np.atleast_1d(axes)
    summary = []
    for ax, game in zip(axes, games):
        runs = load(game)
        # Align on the shared evaluation grid (the final, off-grid eval is dropped here).
        grid = sorted(set.intersection(*[set(df.timesteps) for _, df, _ in runs]))
        ys = np.array([df.set_index("timesteps").loc[grid, "eval_return_mean"].to_numpy() for _, df, _ in runs])
        x = np.array(grid) / 1e6
        for y in ys:
            ax.plot(x, y, color=PPO, alpha=0.22, linewidth=1)
        mean = ys.mean(0)
        ax.fill_between(x, ys.min(0), ys.max(0), color=PPO, alpha=0.12, linewidth=0)
        ax.plot(x, mean, color=PPO, linewidth=2)
        ax.annotate(f"PPO, mean of {len(runs)} seeds", (x[-1], mean[-1]), xytext=(-4, 8), textcoords="offset points",
                    ha="right", va="bottom", color=INK, fontsize=9)
        for b in baselines:
            if b["game"] != game:
                continue
            name = {"random": "random policy", "builtin_cpu": "built-in CPU player"}[b["policy"]]
            ax.axhline(b["return_mean"], color=MUTED, linestyle="--" if b["policy"] == "builtin_cpu" else ":", linewidth=1.2)
            ax.annotate(name, (x[0], b["return_mean"]), xytext=(4, 4), textcoords="offset points", color=MUTED, fontsize=9)
        ax.set_title(TITLES[game], color=INK, fontsize=11, loc="left")
        ax.set_xlabel("Environment steps (millions, 4 frames each)", color=MUTED, fontsize=9)
        ax.set_ylabel(YLABEL[game], color=MUTED, fontsize=9)
        ax.grid(axis="y", color=GRID, linewidth=0.8)
        ax.set_axisbelow(True)
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            ax.spines[side].set_color("#bbbbbb")
        ax.tick_params(colors=MUTED, labelsize=8)

        finals = np.array([df.iloc[-1].eval_return_mean for _, df, _ in runs])
        best = np.array([df.eval_return_mean.max() for _, df, _ in runs])
        walls = [m.get("wall_s", float("nan")) for _, _, m in runs]
        sps = [m.get("steps_per_s", float("nan")) for _, _, m in runs]
        # First eval step where the seed's curve reaches the built-in CPU.
        cpu = next(b["return_mean"] for b in baselines if b["game"] == game and b["policy"] == "builtin_cpu")
        reach = [next((t for t, v in zip(df.timesteps, df.eval_return_mean) if v >= cpu), None) for _, df, _ in runs]
        summary.append(dict(
            game=game,
            seeds=len(runs),
            steps=int(runs[0][1].timesteps.iloc[-1]),
            final_mean=finals.mean(), final_std=finals.std(), final_min=finals.min(), final_max=finals.max(),
            best_mean=best.mean(),
            per_seed=", ".join(f"{s}: {v:.1f}" for (s, _, _), v in zip(runs, finals)),
            reach_cpu=", ".join("never" if r is None else f"{r / 1e6:.1f}M" for r in reach),
            wall_min=np.nanmean(walls) / 60, sps=np.nanmean(sps),
            random=next(b["return_mean"] for b in baselines if b["game"] == game and b["policy"] == "random"),
            cpu=cpu,
        ))
    fig.tight_layout()
    fig.savefig(RESULTS / "learning_curves.png")
    print("wrote", RESULTS / "learning_curves.png")

    lines = [
        "| Game | Seeds | Steps | Random | Built-in CPU | PPO final (mean ± sd) | PPO final range | Per seed | Reached CPU level at | Wall time / run | Train steps/s |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for s in summary:
        lines.append(
            f"| {s['game']} | {s['seeds']} | {s['steps'] / 1e6:.1f}M | {s['random']:.1f} | {s['cpu']:.1f} | "
            f"{s['final_mean']:.1f} ± {s['final_std']:.1f} | {s['final_min']:.1f} to {s['final_max']:.1f} | {s['per_seed']} | "
            f"{s['reach_cpu']} | {s['wall_min']:.1f} min | {s['sps']:,.0f} |"
        )
    (RESULTS / "summary.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
