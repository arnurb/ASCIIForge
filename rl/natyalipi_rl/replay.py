"""Agent replays: record an episode as (game, seed, actions) and play it back exactly.

The games are deterministic for a given seed and action sequence, so a replay
stores no frames: a few bytes per step reproduce the whole episode, in the
browser viewer (examples/replay.html) or here. Optional per-step extras such
as the policy's action probabilities and value estimate are stored alongside
for visual debugging.

    from natyalipi_rl.replay import record_episode, record_sb3, save, verify

    rep = record_sb3(model, "Natyalipi/Volley-v0", seed=7, meta={"run": "ppo seed 0"})
    assert verify(rep)
    save(rep, "volley.json")
"""

from __future__ import annotations

import datetime as _dt
import json
from pathlib import Path
from typing import Any, Callable

import gymnasium as gym
import numpy as np

from . import ENV_TO_GAME, GAMES
from .bridge import AUTOPILOT, Runner

FORMAT = "natyalipi-replay"
VERSION = 1
# One character per agent step: '0'..'9' are action indexes, '*' is the built-in CPU.
_AUTOPILOT_CHAR = "*"


def _encode(actions) -> str:
    return "".join(_AUTOPILOT_CHAR if a == AUTOPILOT else str(int(a)) for a in actions)


def decode_actions(text: str) -> list[int]:
    return [AUTOPILOT if c == _AUTOPILOT_CHAR else int(c) for c in text]


def _resolve(game_or_env_id: str) -> tuple[str, str]:
    if game_or_env_id in ENV_TO_GAME:
        return ENV_TO_GAME[game_or_env_id], game_or_env_id
    if game_or_env_id in GAMES:
        return game_or_env_id, GAMES[game_or_env_id][0]
    raise ValueError(f"unknown game or env id {game_or_env_id!r}")


def record_episode(
    policy: Callable[[np.ndarray], int],
    game: str,
    seed: int,
    *,
    max_steps: int = 10_000,
    frameskip: int = 4,
    extras: Callable[[np.ndarray], dict[str, Any]] | None = None,
    meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Play one episode with `policy(obs) -> action` and return a replay dict.

    `game` is a runner game id ("volley") or an env id ("Natyalipi/Volley-v0").
    `extras(obs)` may return per-step data to store, e.g. {"value": v,
    "probs": [...]}; each key becomes a list in the replay's "extras".
    """
    game, env_id = _resolve(game)
    runner = Runner(game, n=1, frameskip=frameskip, max_steps=max_steps)
    try:
        obs = runner.reset_one(0, seed)
        actions: list[int] = []
        rewards: list[float] = []
        cols: dict[str, list] = {}
        while True:
            if extras is not None:
                for k, v in extras(obs).items():
                    cols.setdefault(k, []).append(v)
            a = int(policy(obs))
            actions.append(a)
            r = runner.step([a])
            rewards.append(float(r.reward[0]))
            if r.terminated[0] or r.truncated[0]:
                break
            obs = r.obs[0]
    finally:
        runner.close()
    rep: dict[str, Any] = {
        "format": FORMAT,
        "version": VERSION,
        "env_id": env_id,
        "game": game,
        "seed": int(seed),
        "frameskip": frameskip,
        "max_steps": max_steps,
        "length": len(actions),
        "total_reward": float(np.sum(rewards)),
        "score": float(r.score[0]),
        "terminated": bool(r.terminated[0]),
        "truncated": bool(r.truncated[0]),
        "action_names": runner.info.actions,
        "actions": _encode(actions),
        "meta": {"recorded": _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="seconds"), **(meta or {})},
    }
    if cols:
        rep["extras"] = cols
    return rep


def record_sb3(model, game: str, seed: int, *, deterministic: bool = True, **kw) -> dict[str, Any]:
    """Record a Stable-Baselines3 model, storing its action probabilities and value estimate per step."""
    import torch

    def policy(obs):
        return model.predict(obs, deterministic=deterministic)[0]

    def extras(obs):
        with torch.no_grad():
            t = torch.as_tensor(obs[None], dtype=torch.float32)
            dist = model.policy.get_distribution(t)
            probs = dist.distribution.probs[0].numpy()
            value = float(model.policy.predict_values(t)[0, 0])
        return {"probs": [round(float(p), 3) for p in probs], "value": round(value, 3)}

    return record_episode(policy, game, seed, extras=extras, **kw)


def replay(rep: dict[str, Any]):
    """Re-run a replay in the headless runner. Yields (step, obs, action, reward)."""
    runner = Runner(rep["game"], n=1, frameskip=rep["frameskip"], max_steps=rep.get("max_steps", 0))
    try:
        obs = runner.reset_one(0, rep["seed"])
        for i, a in enumerate(decode_actions(rep["actions"])):
            r = runner.step([a])
            yield i, obs, a, float(r.reward[0])
            obs = r.final_obs[0] if (r.terminated[0] or r.truncated[0]) else r.obs[0]
    finally:
        runner.close()


def verify(rep: dict[str, Any]) -> bool:
    """True when re-running the actions reproduces the recorded return and length."""
    total, n = 0.0, 0
    for _, _, _, r in replay(rep):
        total += r
        n += 1
    return n == rep["length"] and abs(total - rep["total_reward"]) < 1e-6


def save(rep: dict[str, Any], path: str | Path) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rep, separators=(",", ":")))
    return path


def load(path: str | Path) -> dict[str, Any]:
    rep = json.loads(Path(path).read_text())
    if rep.get("format") != FORMAT:
        raise ValueError(f"{path} is not a {FORMAT} file")
    if rep.get("version", 0) > VERSION:
        raise ValueError(f"{path} uses replay version {rep['version']}; this package reads up to {VERSION}")
    return rep


class RecordReplay(gym.Wrapper):
    """Gymnasium wrapper that saves every episode of a Natyalipi env as a replay file.

    Works with any training or evaluation code that uses the standard API:

        env = RecordReplay(gym.make("Natyalipi/Volley-v0"), "replays/")
    """

    def __init__(self, env: gym.Env, directory: str | Path, prefix: str = "episode", meta: dict | None = None):
        super().__init__(env)
        base = env.unwrapped
        if not hasattr(base, "runner"):
            raise TypeError("RecordReplay needs a Natyalipi env")
        self.directory = Path(directory)
        self.prefix = prefix
        self.meta = meta or {}
        self.episode = 0
        self._seed: int | None = None
        self._actions: list[int] = []
        self._total = 0.0
        self.last_path: Path | None = None

    def reset(self, **kwargs):
        obs, info = self.env.reset(**kwargs)
        self._seed = info["game_seed"]
        self._actions, self._total = [], 0.0
        return obs, info

    def step(self, action):
        obs, r, term, trunc, info = self.env.step(action)
        self._actions.append(AUTOPILOT if action is None else int(action))
        self._total += float(r)
        if term or trunc:
            base = self.env.unwrapped
            game = base.game
            rep = {
                "format": FORMAT,
                "version": VERSION,
                "env_id": GAMES[game][0],
                "game": game,
                "seed": self._seed,
                "frameskip": base.runner.info.frameskip,
                "max_steps": len(self._actions) if trunc else 0,
                "length": len(self._actions),
                "total_reward": self._total,
                "score": info.get("score"),
                "terminated": bool(term),
                "truncated": bool(trunc),
                "action_names": base.action_names,
                "actions": _encode(self._actions),
                "meta": {"recorded": _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="seconds"), **self.meta},
            }
            self.last_path = save(rep, self.directory / f"{self.prefix}-{self.episode:04d}.json")
            self.episode += 1
        return obs, r, term, trunc, info
