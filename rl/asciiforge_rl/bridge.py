"""Bridge to the headless Node runner that steps ASCIIForge games.

The games are TypeScript and stay the single source of truth: the runner
bundles their pure rule functions (the same ones the browser game and its
tests call) and steps a whole batch of copies per request over a pipe. See
rl/js/runner.ts for the wire format.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
RUNNER = HERE / "runner.mjs"
AUTOPILOT = -1

OP_CLOSE, OP_RESET_ALL, OP_STEP, OP_RESET_ONE = 0, 1, 2, 3


def _node() -> str:
    node = os.environ.get("ASCIIFORGE_NODE") or shutil.which("node")
    if not node:
        raise RuntimeError("asciiforge_rl needs Node.js 20+ on PATH (or set ASCIIFORGE_NODE)")
    return node


@dataclass
class StepResult:
    obs: np.ndarray
    reward: np.ndarray
    terminated: np.ndarray
    truncated: np.ndarray
    score: np.ndarray
    ep_return: np.ndarray
    ep_length: np.ndarray
    final_obs: np.ndarray


@dataclass
class GameInfo:
    game: str
    n: int
    frameskip: int
    max_steps: int
    obs_size: int
    actions: list[str]
    obs_names: list[str]
    score_label: str
    raw: dict = field(repr=False, default_factory=dict)


class Runner:
    """One Node process stepping `n` copies of a game in lockstep."""

    def __init__(self, game: str, n: int = 1, frameskip: int = 4, max_steps: int = 0):
        if not RUNNER.exists():
            raise FileNotFoundError(
                f"{RUNNER} is missing. Build it from the repo root with: npm run rl:build"
            )
        self.proc = subprocess.Popen(
            [_node(), str(RUNNER), game, str(n), str(frameskip), str(max_steps)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            bufsize=0,
        )
        header = self.proc.stdout.readline()
        if not header:
            code = self.proc.wait()
            raise RuntimeError(f"runner for '{game}' exited with code {code}")
        h = json.loads(header)
        self.info = GameInfo(
            game=h["game"],
            n=h["n"],
            frameskip=h["frameskip"],
            max_steps=h["maxSteps"],
            obs_size=h["obsSize"],
            actions=h["actions"],
            obs_names=h["obsNames"],
            score_label=h["scoreLabel"],
            raw=h,
        )
        self.n = self.info.n
        self.d = self.info.obs_size
        nd = self.n * self.d
        # Byte layout of a STEP reply.
        self._step_bytes = nd * 4 + self.n * 4 + self.n + self.n * 12 + nd * 4
        self._buf = bytearray(self._step_bytes)
        self._view = memoryview(self._buf)

    # -- low level -------------------------------------------------------
    def _write(self, data: bytes) -> None:
        self.proc.stdin.write(data)

    def _read(self, size: int) -> memoryview:
        view = self._view[:size]
        got = 0
        while got < size:
            k = self.proc.stdout.readinto(view[got:])
            if not k:
                raise RuntimeError("runner closed its output (did the Node process crash?)")
            got += k
        return view

    # -- protocol --------------------------------------------------------
    def reset_all(self, seeds) -> np.ndarray:
        seeds = np.asarray(seeds, dtype="<u4").reshape(self.n)
        self._write(bytes([OP_RESET_ALL]) + seeds.tobytes())
        raw = self._read(self.n * self.d * 4)
        return np.frombuffer(raw, dtype="<f4").reshape(self.n, self.d).copy()

    def reset_one(self, index: int, seed: int) -> np.ndarray:
        self._write(bytes([OP_RESET_ONE]) + np.array([index, seed], dtype="<u4").tobytes())
        raw = self._read(self.d * 4)
        return np.frombuffer(raw, dtype="<f4").copy()

    def step(self, actions) -> StepResult:
        actions = np.asarray(actions, dtype="<i4").reshape(self.n)
        self._write(bytes([OP_STEP]) + actions.tobytes())
        raw = self._read(self._step_bytes)
        n, nd = self.n, self.n * self.d
        o = 0

        def take(dtype, count):
            nonlocal o
            size = np.dtype(dtype).itemsize * count
            arr = np.frombuffer(raw[o : o + size], dtype=dtype).copy()
            o += size
            return arr

        obs = take("<f4", nd).reshape(n, self.d)
        reward = take("<f4", n)
        flags = take("u1", n)
        score = take("<f4", n)
        ep_return = take("<f4", n)
        ep_length = take("<i4", n)
        final_obs = take("<f4", nd).reshape(n, self.d)
        return StepResult(
            obs=obs,
            reward=reward,
            terminated=(flags & 1).astype(bool),
            truncated=(flags & 2).astype(bool),
            score=score,
            ep_return=ep_return,
            ep_length=ep_length,
            final_obs=final_obs,
        )

    def close(self) -> None:
        if self.proc.poll() is None:
            try:
                self._write(bytes([OP_CLOSE]))
                self.proc.stdin.close()
                self.proc.wait(timeout=5)
            except Exception:
                self.proc.kill()

    def __del__(self):  # pragma: no cover - best effort cleanup
        try:
            self.close()
        except Exception:
            pass
