"""Gymnasium (Farama) environments for ASCIIForge games."""

from __future__ import annotations

from typing import Any

import gymnasium as gym
import numpy as np
from gymnasium import spaces

from .bridge import AUTOPILOT, Runner

# Observations are normalised to about [-1, 1]; a ball leaving the field can
# poke slightly past that, so the box leaves headroom.
OBS_BOUND = 2.0


class AsciiForgeEnv(gym.Env):
    """A single ASCIIForge game behind the standard reset/step API.

    Each env owns one headless Node process. For fast training, prefer
    :class:`asciiforge_rl.vec_env.AsciiForgeVecEnv`, which steps many copies
    per round trip.
    """

    metadata = {"render_modes": []}

    def __init__(self, game: str, frameskip: int = 4):
        super().__init__()
        self.runner = Runner(game, n=1, frameskip=frameskip, max_steps=0)
        info = self.runner.info
        self.game = game
        self.action_names = info.actions
        self.obs_names = info.obs_names
        self.action_space = spaces.Discrete(len(info.actions))
        self.observation_space = spaces.Box(-OBS_BOUND, OBS_BOUND, shape=(info.obs_size,), dtype=np.float32)
        self._started = False

    def reset(self, *, seed: int | None = None, options: dict[str, Any] | None = None):
        super().reset(seed=seed)
        game_seed = int(self.np_random.integers(0, 2**32 - 1))
        obs = self.runner.reset_one(0, game_seed)
        self._started = True
        return obs, {"game_seed": game_seed}

    def step(self, action):
        assert self._started, "call reset() before step()"
        a = AUTOPILOT if action is None else int(action)
        r = self.runner.step([a])
        terminated = bool(r.terminated[0])
        info: dict[str, Any] = {}
        obs = r.obs[0]
        if terminated:
            # The runner already began a new episode; report the one that ended.
            obs = r.final_obs[0]
            info["score"] = float(r.score[0])
            self._started = False
        return obs, float(r.reward[0]), terminated, False, info

    def close(self):
        self.runner.close()
