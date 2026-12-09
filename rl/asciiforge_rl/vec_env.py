"""Batched Stable-Baselines3 VecEnv: N game copies in one Node process.

One pipe round trip steps every copy, which is what makes training fast. It
follows SB3's VecEnv contract (auto reset, ``terminal_observation`` and
``TimeLimit.truncated`` in infos, Monitor-style ``episode`` info) so PPO, A2C,
DQN and SB3's evaluation helpers work unchanged.
"""

from __future__ import annotations

import numpy as np
from gymnasium import spaces
from stable_baselines3.common.vec_env.base_vec_env import VecEnv

from .bridge import Runner
from .env import OBS_BOUND


class AsciiForgeVecEnv(VecEnv):
    def __init__(self, game: str, n_envs: int = 8, frameskip: int = 4, max_steps: int = 10_000, seed: int = 0):
        self.runner = Runner(game, n=n_envs, frameskip=frameskip, max_steps=max_steps)
        info = self.runner.info
        obs_space = spaces.Box(-OBS_BOUND, OBS_BOUND, shape=(info.obs_size,), dtype=np.float32)
        super().__init__(n_envs, obs_space, spaces.Discrete(len(info.actions)))
        self.game = game
        self.score_label = info.score_label
        self._seed = seed
        self._actions = np.zeros(n_envs, dtype=np.int32)

    # SB3 calls seed() before reset(); copy i of seed s plays game seeds
    # s*n + i, then s*n + i + n, ... so every episode in a run is distinct.
    def seed(self, seed: int | None = None):
        if seed is not None:
            self._seed = int(seed)
        return [self._seed * self.num_envs + i for i in range(self.num_envs)]

    def reset(self):
        seeds = [(self._seed * self.num_envs + i) % 2**32 for i in range(self.num_envs)]
        return self.runner.reset_all(seeds)

    def step_async(self, actions):
        self._actions = np.asarray(actions, dtype=np.int32).reshape(self.num_envs)

    def step_wait(self):
        r = self.runner.step(self._actions)
        dones = r.terminated | r.truncated
        infos = [{} for _ in range(self.num_envs)]
        for i in np.flatnonzero(dones):
            infos[i] = {
                "terminal_observation": r.final_obs[i],
                "TimeLimit.truncated": bool(r.truncated[i]),
                "episode": {"r": float(r.ep_return[i]), "l": int(r.ep_length[i]), "score": float(r.score[i])},
            }
        return r.obs, r.reward.astype(np.float32), dones, infos

    def close(self):
        self.runner.close()

    def get_attr(self, attr_name, indices=None):
        return [getattr(self, attr_name)] * len(self._get_indices(indices))

    def set_attr(self, attr_name, value, indices=None):
        setattr(self, attr_name, value)

    def env_method(self, method_name, *args, indices=None, **kwargs):
        raise NotImplementedError("AsciiForgeVecEnv copies live in Node; env_method is not supported")

    def env_is_wrapped(self, wrapper_class, indices=None):
        # The runner reports Monitor-style episode stats itself.
        from stable_baselines3.common.monitor import Monitor

        return [wrapper_class is Monitor] * len(self._get_indices(indices))

    def _get_indices(self, indices):
        if indices is None:
            return range(self.num_envs)
        if isinstance(indices, int):
            return [indices]
        return indices
