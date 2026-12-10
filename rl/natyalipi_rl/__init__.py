"""natyalipi_rl: Gymnasium environments for games built with Natyalipi.

Optional companion to the engine. Importing it registers:

    Natyalipi/Volley-v0      two-paddle rally vs the built-in CPU (first to 7)
    Natyalipi/Bricksmith-v0  brick breaker, five levels, three lives

    import gymnasium as gym
    import natyalipi_rl  # noqa: F401
    env = gym.make("Natyalipi/Volley-v0")
"""

from gymnasium.envs.registration import register

from .bridge import AUTOPILOT, Runner
from .env import NatyalipiEnv

__all__ = ["AUTOPILOT", "NatyalipiEnv", "Runner", "GAMES"]
__version__ = "0.1.0"

# game id -> (env id, max agent steps per episode)
GAMES = {
    "volley": ("Natyalipi/Volley-v0", 10_000),
    "bricksmith": ("Natyalipi/Bricksmith-v0", 10_000),
}

for _game, (_env_id, _max_steps) in GAMES.items():
    register(
        id=_env_id,
        entry_point="natyalipi_rl.env:NatyalipiEnv",
        kwargs={"game": _game},
        max_episode_steps=_max_steps,
    )
