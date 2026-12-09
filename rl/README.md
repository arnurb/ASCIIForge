# asciiforge-rl

Optional reinforcement-learning package for games built with ASCIIForge. It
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
npm ci && npm run rl:build             # bundles rl/js into asciiforge_rl/runner.mjs
pip install -e rl                      # gymnasium + numpy
pip install -e "rl[train]"             # + stable-baselines3, torch, matplotlib
```

```python
import gymnasium as gym
import asciiforge_rl  # registers the envs

env = gym.make("ASCIIForge/Volley-v0")
obs, info = env.reset(seed=0)
obs, reward, terminated, truncated, info = env.step(env.action_space.sample())
```

For training, use the batched vector env (one pipe round trip steps every copy):

```python
from stable_baselines3 import PPO
from asciiforge_rl.vec_env import AsciiForgeVecEnv

env = AsciiForgeVecEnv("volley", n_envs=16)
PPO("MlpPolicy", env).learn(1_000_000)
```

## Environments

| Env id | Game | Actions | Observation | Reward | Episode ends |
|---|---|---|---|---|---|
| `ASCIIForge/Volley-v0` | the engine's two-paddle rally game (`examples/sketches/pong.ts`); agent plays left vs the built-in CPU | `Discrete(3)`: stay, up, down | 8 floats: ball position and velocity, both paddles, serving flag, score gap | +1 per point won, −1 per point lost | first to 7, or 10,000 steps |
| `ASCIIForge/Bricksmith-v0` | Bricksmith brick breaker, all 5 levels, 3 lives | `Discrete(4)`: stay, launch, left, right | 129 floats: paddle, lowest ball, ball count, nearest capsule, lives, level, serving flag, and the 9×13 brick field (hits left / 3, steel −1) | change in the game's own score | last life lost, all levels cleared, or 10,000 steps |

Every agent step repeats the action for 4 engine frames at the engine's fixed
60 Hz step (Atari-style action repeat), so a step is 1/15 s of game time.
Observations are normalised to roughly [−1, 1]. Same seed and same actions
replay exactly.

Action `-1` (`asciiforge_rl.AUTOPILOT`) hands that step to the game's own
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

## Adding a game

1. Keep the game's rules in pure functions on a plain state object (the engine
   convention already).
2. Add an adapter to `rl/js/games.ts`: action list, observation layout and
   names, reward, and `done()`. Add it to `GAMES`.
3. Register an env id in `asciiforge_rl/__init__.py`.
4. `tests/rl.test.ts` and `rl/tests` pick it up automatically.

## Benchmarks

`benchmarks/train_ppo.py` trains PPO (Stable-Baselines3) on a game with a fixed
seed, evaluating every 100k steps on held-out game seeds, and
`benchmarks/plot.py` draws the curves. Results and how to reproduce them are in
[`benchmarks/REPORT.md`](benchmarks/REPORT.md).

## Tests

```bash
npx vitest run tests/rl.test.ts        # adapters: layout, determinism, CPU sanity
python -m pytest rl/tests              # Gymnasium env checker, seeding, batching, SB3 VecEnv
```
