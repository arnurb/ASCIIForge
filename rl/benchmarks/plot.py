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
INK, MUTED, GRID = "#191919", "#666666", "#e6e6e6"
BLUE, ORANGE = "#257de0", "#f47230"

# One panel per game; each series is one results folder.
PANELS = [
    dict(title="Volley (vs built-in CPU, first to 7)", ylabel="Eval return (points won − lost)", baseline_game="volley",
         series=[("volley", "PPO", BLUE)]),
    dict(title="Bricksmith (5 levels, 3 lives)", ylabel="Eval return (game score)", baseline_game="bricksmith",
         series=[("bricksmith", "PPO, v1 (auto-launch)", BLUE), ("bricksmith-v0", "PPO, v0 (can stall)", ORANGE)]),
]


def load(game: str):
    runs = []
    for csv in sorted((RESULTS / game).glob("ppo_seed*.csv")):
        meta_path = csv.with_suffix(".json")
        meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        runs.append((int(csv.stem.removeprefix("ppo_seed")), pd.read_csv(csv), meta))
    return runs


def main():
    baselines = json.loads((RESULTS / "baselines.json").read_text())
    base = {(b["game"], b["policy"]): b for b in baselines}
    fig, axes = plt.subplots(1, len(PANELS), figsize=(6.4 * len(PANELS), 4.2), dpi=150)
    summary = []
    for ax, panel in zip(np.atleast_1d(axes), PANELS):
        xmax = 0.0
        for game, label, color in panel["series"]:
            runs = load(game)
            if not runs:
                continue
            # Align on the shared evaluation grid (the final, off-grid eval is dropped here).
            grid = sorted(set.intersection(*[set(df.timesteps) for _, df, _ in runs]))
            ys = np.array([df.set_index("timesteps").loc[grid, "eval_return_mean"].to_numpy() for _, df, _ in runs])
            x = np.array(grid) / 1e6
            xmax = max(xmax, x[-1])
            for y in ys:
                ax.plot(x, y, color=color, alpha=0.2, linewidth=1)
            ax.fill_between(x, ys.min(0), ys.max(0), color=color, alpha=0.1, linewidth=0)
            ax.plot(x, ys.mean(0), color=color, linewidth=2, label=f"{label}, mean of {len(runs)} seeds")

            finals = np.array([df.iloc[-1].eval_return_mean for _, df, _ in runs])
            cpu = base[(panel["baseline_game"], "builtin_cpu")]["return_mean"]
            reach = [next((t for t, v in zip(df.timesteps, df.eval_return_mean) if v >= cpu), None) for _, df, _ in runs]
            summary.append(dict(
                game=game, seeds=len(runs), steps=int(runs[0][1].timesteps.iloc[-1]),
                final_mean=finals.mean(), final_std=finals.std(), final_min=finals.min(), final_max=finals.max(),
                per_seed=", ".join(f"{s}: {v:.1f}" for (s, _, _), v in zip(runs, finals)),
                reach_cpu=", ".join("never" if r is None else f"{r / 1e6:.1f}M" for r in reach),
                wall_min=np.nanmean([m.get("wall_s", np.nan) for _, _, m in runs]) / 60,
                sps=np.nanmean([m.get("steps_per_s", np.nan) for _, _, m in runs]),
                random=base[(panel["baseline_game"], "random")]["return_mean"], cpu=cpu,
            ))
        for policy, name, style in (("builtin_cpu", "built-in CPU player", "--"), ("random", "random policy", ":")):
            v = base[(panel["baseline_game"], policy)]["return_mean"]
            ax.axhline(v, color=MUTED, linestyle=style, linewidth=1.2)
            ax.annotate(name, (xmax, v), xytext=(-4, 4), textcoords="offset points", ha="right", color=MUTED, fontsize=9)
        ax.set_title(panel["title"], color=INK, fontsize=11, loc="left")
        ax.set_xlabel("Environment steps (millions, 4 frames each)", color=MUTED, fontsize=9)
        ax.set_ylabel(panel["ylabel"], color=MUTED, fontsize=9)
        ax.grid(axis="y", color=GRID, linewidth=0.8)
        ax.set_axisbelow(True)
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            ax.spines[side].set_color("#bbbbbb")
        ax.tick_params(colors=MUTED, labelsize=8)
        ax.legend(loc="center right", frameon=False, fontsize=9, labelcolor=INK)
    fig.tight_layout()
    fig.savefig(RESULTS / "learning_curves.png")
    print("wrote", RESULTS / "learning_curves.png")

    lines = [
        "| Env | Seeds | Steps | Random | Built-in CPU | PPO final (mean ± sd) | PPO final range | Per seed | Reached CPU level at | Wall time / run | Train steps/s |",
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
