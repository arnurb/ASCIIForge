"""asciiforge_rl: Gymnasium environments for games built with ASCIIForge.

Optional companion to the engine. Importing it registers:

    ASCIIForge/Volley-v0      two-paddle rally vs the built-in CPU (first to 7)
    ASCIIForge/Bricksmith-v0  brick breaker, five levels, three lives

    import gymnasium as gym
    import asciiforge_rl  # noqa: F401
    env = gym.make("ASCIIForge/Volley-v0")
"""

from gymnasium.envs.registration import register

from .bridge import AUTOPILOT, Runner
from .env import AsciiForgeEnv

__all__ = ["AUTOPILOT", "AsciiForgeEnv", "Runner", "GAMES"]
__version__ = "0.1.0"

# game id -> (env id, max agent steps per episode)
GAMES = {
    "volley": ("ASCIIForge/Volley-v0", 10_000),
    "bricksmith": ("ASCIIForge/Bricksmith-v0", 10_000),
}

for _game, (_env_id, _max_steps) in GAMES.items():
    register(
        id=_env_id,
        entry_point="asciiforge_rl.env:AsciiForgeEnv",
        kwargs={"game": _game},
        max_episode_steps=_max_steps,
    )
