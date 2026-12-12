# natyalipi-rl

Optional reinforcement-learning package for games built with Natyalipi. It
exposes games as [Gymnasium](https://gymnasium.farama.org/) environments (the
Farama Foundation API that Minigrid, Atari and MuJoCo envs share), so any
Gymnasium-compatible library (Stable-Baselines3, CleanRL, RLlib, TorchRL...)
can train agents on them: test players for new games, difficulty tuning,
playtesting bots.

It lives outside the engine. Nothing in `src/` imports it, the site build never
bundles it, and game developers who only want the engine can ignore the `rl/`
folder entirely.

## Quick start

```bash
npm ci && npm run rl:build             # bundles rl/js into natyalipi_rl/runner.mjs
pip install -e rl                      # gymnasium + numpy
pip install -e "rl[train]"             # + stable-baselines3, torch, matplotlib
```

```python
import gymnasium as gym
import natyalipi_rl  # registers the envs

env = gym.make("Natyalipi/Volley-v0")
obs, info = env.reset(seed=0)
obs, reward, terminated, truncated, info = env.step(env.action_space.sample())
```

For training, use the batched vector env (one pipe round trip steps every copy):

```python
from stable_baselines3 import PPO
from natyalipi_rl.vec_env import NatyalipiVecEnv

env = NatyalipiVecEnv("volley", n_envs=16)
PPO("MlpPolicy", env).learn(1_000_000)
```

## Environments

| Env id | Game | Actions | Observation | Reward | Episode ends |
|---|---|---|---|---|---|
| `Natyalipi/Volley-v0` | the engine's two-paddle rally game (`examples/sketches/pong.ts`); agent plays left vs the built-in CPU | `Discrete(3)`: stay, up, down | 8 floats: ball position and velocity, both paddles, serving flag, score gap | +1 per point won, −1 per point lost | first to 7, or 10,000 steps |
| `Natyalipi/Bricksmith-v1` | Bricksmith brick breaker, all 5 levels, 3 lives; the ball launches itself 2.5 s after a serve, as for the in-game CPU | `Discrete(4)`: stay, launch, left, right | 129 floats: paddle, lowest ball, ball count, nearest capsule, lives, level, serving flag, and the 9×13 brick field (hits left / 3, steel −1) | change in the game's own score | last life lost, all levels cleared, or 10,000 steps |

`Natyalipi/Bricksmith-v0` is the same game without auto-launch. Policies
trained on it can learn to never launch and stall the episode until the step
limit, so use v1; v0 stays only to reproduce the first benchmark.

Every agent step repeats the action for 4 engine frames at the engine's fixed
60 Hz step (Atari-style action repeat), so a step is 1/15 s of game time.
Observations are normalised to roughly [−1, 1]. Same seed and same actions
replay exactly.

Action `-1` (`natyalipi_rl.AUTOPILOT`) hands that step to the game's own
built-in CPU player, which gives a free scripted baseline.

## How the bridge works

The games are TypeScript and stay the single source of truth. Each game already
keeps its rules in pure functions (`newPong`/`stepPong`,
`newBricksmith`/`stepBricksmith`) that the browser game and the unit tests call.
`rl/js/games.ts` wraps those in a small adapter (reset, tick, observe, score),
and `rl/js/runner.ts` steps N copies in one headless Node process. esbuild
bundles that into a 32 KB `runner.mjs` with only the engine code the games use.

Python talks to the runner over stdin/stdout with a fixed binary layout
(documented at the top of `runner.ts`): one request carries all N actions, one
reply carries all N observations, rewards, done flags and episode stats.
Finished copies reset themselves in Node with the next seed in their sequence.

Why this and not the alternatives:

* **Porting game logic to Python** would double every game and drift. The
  runner reuses the exact code players run.
* **One process per env** (Gymnasium's `AsyncVectorEnv`) pays a round trip per
  env per step. Batching in one process pays it once per step for all copies.
* **Running a browser** (Playwright) would add rendering cost the agent does
  not need.

Measured on a 4-core cloud VM: about 130,000 env steps/s for Volley and 35,000
for Bricksmith with 16 copies of random play, against roughly 11,000 steps/s
for a whole PPO training loop. The simulator is not the bottleneck.

## Replays

Every episode can be saved as a replay: the env id, the seed and one character
per agent step. The games are deterministic, so that is enough to play the
episode back exactly, frame for frame, with the real game graphics. A 2,500-step
Volley match is about 65 KB including the policy's action probabilities and
value estimate per step.

```python
from natyalipi_rl.replay import RecordReplay, record_sb3, save, verify

# A trained Stable-Baselines3 model, with its probabilities and values per step:
rep = record_sb3(model, "Natyalipi/Bricksmith-v1", seed=7, meta={"run": "ppo seed 2"})
assert verify(rep)            # re-runs the actions headlessly and checks the return
save(rep, "bricksmith.json")

# Or record every episode of any Gymnasium loop:
env = RecordReplay(gym.make("Natyalipi/Volley-v0"), "replays/")
```

Open a replay in the **replay viewer** (`examples/replay.html`, on the site as
[agent replays](https://arnurb.github.io/Natyalipi/examples/replay.html)):
drop the file on the page, or link to it with `?src=<url>`. It plays the
episode at 0.25× to 16×, steps one agent step at a time, scrubs a timeline of
return, value estimate and rewards, shows the action probabilities and the
exact observation the agent saw, checks that the replay reproduces, and records
the game canvas to a WebM video. `&step=N&autoplay=1&clean=1` opens a game-only
view at a given moment, for slides and papers.

Exact playback across machines needs bit-identical physics. `Math.sin` and
friends may differ by an ulp between JavaScript engines (Node and Chrome do),
and a rally amplifies that within seconds, so game rules use the engine's
deterministic `dsin`, `dcos`, `datan2` and `dhypot` (`src/core/dmath.ts`).

## Adding a game

1. Keep the game's rules in pure functions on a plain state object (the engine
   convention already).
2. Add an adapter to `rl/js/games.ts`: action list, observation layout and
   names, reward, and `done()`. Add it to `GAMES`.
3. Register an env id in `natyalipi_rl/__init__.py`.
4. Use `dsin`/`dcos`/`datan2`/`dhypot` instead of `Math` trig in the rules, so replays play back the same everywhere.
5. Export a view function that draws a state (like `pongView` or `bricksmithView`) and add it to the replay viewer.
6. `tests/rl.test.ts` and `rl/tests` pick it up automatically.

## Benchmarks

`benchmarks/train_ppo.py` trains PPO (Stable-Baselines3) on a game with a fixed
seed, evaluating every 100k steps on held-out game seeds, and
`benchmarks/plot.py` draws the curves. Results and how to reproduce them are in
[`benchmarks/REPORT.md`](benchmarks/REPORT.md).

## Tests

```bash
npx vitest run tests/rl.test.ts        # adapters: layout, determinism, CPU sanity
python -m pytest rl/tests              # Gymnasium env checker, seeding, batching, SB3 VecEnv, replays
npx vitest run tests/replay.test.ts    # viewer playback, and that shipped sample replays reproduce in JS
```
