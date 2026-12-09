# PPO baselines on ASCIIForge games

First benchmark of the `asciiforge-rl` package: Stable-Baselines3 PPO on two
ASCIIForge games, 5 seeds each, 5M environment steps per run.

![Learning curves](results/learning_curves.png)

Each faint line is one seed (16 held-out evaluation episodes, greedy policy,
every 100k steps); the bold line is the mean and the band spans min to max.

## Results

Final models re-evaluated on 100 held-out episodes each (`final_eval.py`):

| Game | Random | Built-in CPU | PPO, 5 seeds (mean of per-seed means) | Per seed | Notes |
|---|---|---|---|---|---|
| Volley (return = points won − lost) | −6.7 | −0.6 | **+4.85** | 4.94, 4.79, 4.92, 4.90, 4.69 | PPO wins 97 to 100% of matches against the CPU |
| Bricksmith (return = game score) | 46 | 4,793 * | **1,233** | 919, 972, 1,750, 1,421, 1,103 | 1 to 23% of episodes hit the 10,000-step limit |

\* The built-in Bricksmith CPU never loses a ball, so every one of its
episodes runs to the 10,000-step cap: its score is a ceiling set by the time
limit, not a peer score.

Learning-curve summary (16-episode evals, `results/summary.md`):

| Game | Reached the built-in CPU's level at | Wall time per 5M-step run | Training throughput |
|---|---|---|---|
| Volley | 0.2M to 0.3M steps (all 5 seeds) | 7.0 min | 11,900 steps/s |
| Bricksmith | not within 5M | 11.2 min | 7,450 steps/s |

### What this says

* **Volley is solved by a plain MLP PPO.** All five seeds pass the built-in
  CPU within 300k steps (about 20 s of training) and settle at winning about
  7 to 2. Seed spread is small, so this env is a good fast smoke test for any
  new algorithm or engine change.
* **Bricksmith is a real benchmark.** PPO climbs steadily but is far from the
  scripted player after 5M steps and still rising, with wide seed variance
  (one seed hit 2,821 in a mid-run eval). This mirrors Atari Breakout, which
  usually gets 10M+ frames.
* **One environment-design finding.** Some greedy Bricksmith policies learn
  to never press launch after losing a ball, which stalls the episode until
  the step limit (23% of episodes for seed 1). Atari benchmarks hit the same
  thing. Options: auto-launch after the serve timer, as the in-game CPU
  does, or end the episode on a long idle.

## Setup (identical for both games)

* Algorithm: SB3 `PPO("MlpPolicy")`, pi and vf heads 64×64 tanh, Atari-style
  hyperparameters: `n_steps=128`, 16 envs, `batch_size=256`, `n_epochs=4`,
  `lr=2.5e-4`, `gamma=0.99`, `gae_lambda=0.95`, `clip_range=0.1`,
  `ent_coef=0.01`, `vf_coef=0.5`, `max_grad_norm=0.5`. No tuning per game.
* Bricksmith only: `VecNormalize(norm_reward=True)` for training, because
  brick points are 5 to 50+ per hit. Evaluation always reports raw score.
* Env: frameskip 4 at the engine's 60 Hz step, 10,000-step episode cap.
* Seeds: training run `s` plays game seeds `16·s + i`, then `+16` per episode.
  Learning-curve evals use game seeds from 1,000,000, the final evals from
  2,000,000, so evaluation never reuses a training episode.
* Reference policies: uniform random, and action `-1` (the game's own CPU).
* Machine: 4-core x86_64 cloud VM, CPU only, 4 runs in parallel, 1 torch
  thread each. Python 3.13.18, torch 2.15.0, SB3 2.9.2, Gymnasium 1.4.0,
  NumPy 2.5.3, Node 22.23.5. Engine commit 5966e2f.

Per-run config, versions and wall time are in `results/<game>/ppo_seed<N>.json`;
eval rows in the matching `.csv`.

## Reproduce

```bash
npm ci && npm run rl:build
pip install -e "rl[train]"
python rl/benchmarks/train_ppo.py baselines
for g in volley bricksmith; do for s in 0 1 2 3 4; do
  python rl/benchmarks/train_ppo.py --game $g --seed $s --timesteps 5000000 --eval-every 100000
done; done
python rl/benchmarks/final_eval.py
python rl/benchmarks/plot.py
```

Same seed on the same machine and library versions gives the same game
episodes; PyTorch CPU kernels can still differ slightly across machines.

## Possible next steps

1. Fix the Bricksmith stall (auto-launch or idle cut-off) and rerun at 20M steps.
2. A glyph observation: the agent sees the same 80×45 character grid a player
   does (via the engine's headless renderer), which is the ASCII analogue of
   Atari pixels and the natural Minigrid-style `image` observation.
3. A grid-world game (Unspell, Afterglyph or Turnstone) with Minigrid's
   `Dict(image, direction, mission)` observation for language-conditioned tasks.
4. More algorithms on the same harness (DQN, A2C, recurrent PPO) and a
   CleanRL single-file script for comparison.
5. A "test player" workflow for game developers: train on a new level and
   report whether it is beatable and how fast.
