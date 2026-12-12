# PPO baselines on Natyalipi games

Stable-Baselines3 PPO on two Natyalipi games, 5 seeds each:

* **Volley** (`Natyalipi/Volley-v0`), 5M environment steps per run
* **Bricksmith** (`Natyalipi/Bricksmith-v1`), 10M steps per run, plus the
  first run on `Bricksmith-v0` (5M steps), whose policies could stall

![Learning curves](results/learning_curves.png)

Each faint line is one seed (16 held-out evaluation episodes, greedy policy,
every 100k steps for Volley and Bricksmith v0, every 200k for v1); the bold
line is the mean and the band spans min to max.

Watch the agents in the [replay viewer](https://arnurb.github.io/Natyalipi/examples/replay.html):
a Volley match, a Bricksmith v1 run, and a v0 agent stalling.

## Results

Final models on 100 held-out episodes each (`final_eval.py`), with the
reference policies on the same 100 episodes:

| Env | Random | Built-in CPU | PPO, 5 seeds (mean of per-seed means) | Per seed | Episodes stuck at the 10k-step limit |
|---|---|---|---|---|---|
| Volley (return = points won − lost) | −6.9 | −0.9 | **+4.71**, wins 95 to 98% of matches | 4.36, 4.84, 4.88, 4.67, 4.82 | 0% |
| Bricksmith v1, 10M steps (game score) | 49 | 4,763 * | **1,830** | 1,406, 2,004, 1,756, 2,396, 1,587 | 0 to 2% |
| Bricksmith v0, 5M steps (game score) | 51 | 4,763 * | **1,211** | 921, 950, 1,649, 1,432, 1,103 | 0 to 31% |

\* The built-in Bricksmith CPU never loses a ball, so every one of its
episodes runs to the 10,000-step cap: its score is a ceiling set by the time
limit, not a peer score.

Learning-curve summary (16-episode evals, `results/summary.md`):

| Env | Reached the built-in CPU's level at | Wall time per run | Training throughput |
|---|---|---|---|
| Volley | 0.2M to 0.3M steps (all 5 seeds) | 7.0 min (5M steps) | 11,900 steps/s |
| Bricksmith v1 | not within 10M | 17.4 min (10M steps) | 9,600 steps/s |
| Bricksmith v0 | not within 5M | 11.2 min (5M steps) | 7,450 steps/s |

### What this says

* **Volley is solved by a plain MLP PPO.** All five seeds pass the built-in
  CPU within 300k steps (about 20 s of training) and settle at winning about
  7 to 2. Seed spread is small, so this env is a good fast smoke test for any
  new algorithm or engine change.
* **Bricksmith is a real benchmark.** v1 keeps improving to 10M steps (mean
  1,830, best seed 2,396) and is still rising, but is far from the scripted
  player, with wide seed variance. This mirrors Atari Breakout, which usually
  gets 10M+ frames from pixels.
* **The stall fix removes stuck episodes without changing learning speed.** At
  5M steps v1 and v0 score about the same (1,188 vs 1,251 in the 16-episode
  evals, within seed noise). What changes is that v0 policies stall in up to
  31% of episodes and v1 policies in at most 2%. The replay viewer
  shows why v0 stalls: after losing a ball, the greedy policy splits between
  "right" (0.56) and "launch" (0.42) and keeps picking "right", pinning the
  paddle in the corner. v1 launches the ball on its own 2.5 s after a serve,
  as the in-game CPU does.

## Setup (identical for both games)

* Algorithm: SB3 `PPO("MlpPolicy")`, pi and vf heads 64×64 tanh, Atari-style
  hyperparameters: `n_steps=128`, 16 envs, `batch_size=256`, `n_epochs=4`,
  `lr=2.5e-4`, `gamma=0.99`, `gae_lambda=0.95`, `clip_range=0.1`,
  `ent_coef=0.01`, `vf_coef=0.5`, `max_grad_norm=0.5`. No tuning per game.
* Bricksmith only: `VecNormalize(norm_reward=True)` for training, because
  brick points are 5 to 50+ per hit. Evaluation always reports raw score.
* Env: frameskip 4 at the engine's 60 Hz step, 10,000-step episode cap.
* Seeds: training run `s` plays game seeds `16·s + i`, then `+16` per episode.
  Learning-curve evals use game seeds from 1,000,000, the final evals and the
  reference policies from 2,000,000, and the sample replays from 3,000,000, so
  evaluation never reuses a training episode.
* Reference policies: uniform random, and action `-1` (the game's own CPU).
* Machine: 4-core x86_64 cloud VM, CPU only, 4 runs in parallel, 1 torch
  thread each. Python 3.13.18, torch 2.15.0, SB3 2.9.2, Gymnasium 1.4.0,
  NumPy 2.5.3, Node 22.23.5. Engine commits 5966e2f (Volley, Bricksmith v0)
  and d448a07 (Bricksmith v1).
* Deterministic trig: after these runs the game rules moved from `Math.sin`,
  `Math.cos`, `Math.atan2` and `Math.hypot` to the engine's bit-identical
  `dsin`, `dcos`, `datan2` and `dhypot`, so replays play back the same in
  every browser. That changes trajectories at the last bit only. The learning
  curves were evaluated before the change; the final evals, reference policies
  and replays after it, with the same trained models.

Per-run config, versions and wall time are in `results/<env>/ppo_seed<N>.json`;
eval rows in the matching `.csv`; final evals in `results/final_eval.json`;
reference policies in `results/baselines.json`.

## Reproduce

```bash
npm ci && npm run rl:build
pip install -e "rl[train]"
python rl/benchmarks/train_ppo.py baselines
for s in 0 1 2 3 4; do
  python rl/benchmarks/train_ppo.py --game volley --seed $s --timesteps 5000000 --eval-every 100000
  python rl/benchmarks/train_ppo.py --game bricksmith --seed $s --timesteps 10000000 --eval-every 200000
  python rl/benchmarks/train_ppo.py --game bricksmith-v0 --seed $s --timesteps 5000000 --eval-every 100000
done
python rl/benchmarks/final_eval.py
python rl/benchmarks/plot.py
python rl/benchmarks/record_replays.py   # sample replays for the viewer
```

Same seed on the same machine and library versions gives the same game
episodes; PyTorch CPU kernels can still differ slightly across machines, so a
retrained model may differ. A saved replay always plays back exactly.

## Possible next steps

1. A glyph observation: the agent sees the same 80×45 character grid a player
   does (via the engine's headless renderer), the ASCII analogue of Atari
   pixels and the natural Minigrid-style `image` observation.
2. A grid-world game (Unspell, Afterglyph or Turnstone) with Minigrid's
   `Dict(image, direction, mission)` observation for language-conditioned tasks.
3. More algorithms on the same harness (DQN, A2C, recurrent PPO) and a
   CleanRL single-file script for comparison.
4. A "test player" workflow for game developers: train on a new level and
   report whether it is beatable and how fast, with replays of the attempts.
