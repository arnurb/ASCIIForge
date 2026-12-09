import { AUTOPILOT, GAMES, type GameEnv } from './games';

/**
 * Headless batch runner: steps N copies of one game for a Python client.
 *
 * Started as `node runner.mjs <game> <n> <frameskip> <maxSteps>`. It writes one
 * JSON line describing the game, then serves binary requests on stdin and
 * answers on stdout. All numbers are little-endian. One request steps every
 * copy at once, so the per-step cost of crossing the process boundary is paid
 * once per batch, not once per environment.
 *
 *   op 1 RESET_ALL  u32 seed[n]                -> f32 obs[n*d]
 *   op 2 STEP       i32 action[n]              -> f32 obs[n*d], f32 reward[n], u8 flags[n],
 *                                                 f32 score[n], f32 epReturn[n], i32 epLength[n], f32 finalObs[n*d]
 *   op 3 RESET_ONE  u32 index, u32 seed        -> f32 obs[d]
 *   op 0 CLOSE
 *
 * flags bit 0 is terminated (the game ended), bit 1 is truncated (hit maxSteps).
 * A finished copy resets itself at once with the next seed in its sequence
 * (seed + n), so obs is already the next episode's first observation and
 * finalObs holds the last observation of the one that ended. score, epReturn
 * and epLength describe the episode that ended and are 0 otherwise.
 * Action -1 lets the game's built-in CPU play that step.
 */

const [gameId = '', nArg = '1', skipArg = '4', maxArg = '0'] = process.argv.slice(2);
const spec = GAMES[gameId];
if (!spec) {
  process.stderr.write(`unknown game '${gameId}', expected one of: ${Object.keys(GAMES).join(', ')}\n`);
  process.exit(2);
}
const n = Math.max(1, Number(nArg) | 0);
const frameskip = Math.max(1, Number(skipArg) | 0);
const maxSteps = Math.max(0, Number(maxArg) | 0);
const d = spec.obsSize;

const envs: GameEnv[] = [];
const seeds = new Uint32Array(n);
const steps = new Int32Array(n);
const returns = new Float64Array(n);
for (let i = 0; i < n; i++) envs.push(spec.create(i));

// Reusable reply buffers.
const obs = new Float32Array(n * d);
const reward = new Float32Array(n);
const flags = new Uint8Array(n);
const scoreBuf = new Float32Array(n);
const retBuf = new Float32Array(n);
const lenBuf = new Int32Array(n);
const finalObs = new Float32Array(n * d);

function resetEnv(i: number, seed: number): void {
  seeds[i] = seed >>> 0;
  steps[i] = 0;
  returns[i] = 0;
  envs[i]!.reset(seeds[i]!);
}

function send(...parts: ArrayBufferView[]): void {
  for (const p of parts) process.stdout.write(new Uint8Array(p.buffer, p.byteOffset, p.byteLength));
}

function step(actions: Int32Array): void {
  for (let i = 0; i < n; i++) {
    const env = envs[i]!;
    const a = actions[i]!;
    let r = 0;
    for (let k = 0; k < frameskip && !env.done(); k++) r += env.tick(a);
    steps[i]!++;
    returns[i]! += r;
    reward[i] = r;
    const terminated = env.done();
    const truncated = !terminated && maxSteps > 0 && steps[i]! >= maxSteps;
    flags[i] = (terminated ? 1 : 0) | (truncated ? 2 : 0);
    if (terminated || truncated) {
      env.observe(finalObs, i * d);
      scoreBuf[i] = env.score();
      retBuf[i] = returns[i]!;
      lenBuf[i] = steps[i]!;
      resetEnv(i, seeds[i]! + n);
    } else {
      scoreBuf[i] = 0;
      retBuf[i] = 0;
      lenBuf[i] = 0;
    }
    env.observe(obs, i * d);
  }
  send(obs, reward, flags, scoreBuf, retBuf, lenBuf, finalObs);
}

process.stdout.write(
  JSON.stringify({
    game: spec.id,
    n,
    frameskip,
    maxSteps,
    obsSize: d,
    actions: spec.actions,
    obsNames: spec.obsNames,
    scoreLabel: spec.scoreLabel,
  }) + '\n',
);

let pending: Buffer = Buffer.alloc(0);
process.stdin.on('data', (chunk: Buffer) => {
  pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
  for (;;) {
    if (pending.length < 1) return;
    const op = pending[0]!;
    const need = op === 1 || op === 2 ? 1 + 4 * n : op === 3 ? 9 : 1;
    if (pending.length < need) return;
    const body = Buffer.from(pending.subarray(1, need));
    pending = pending.subarray(need);
    if (op === 0) process.exit(0);
    if (op === 1) {
      const s = new Uint32Array(body.buffer, body.byteOffset, n);
      for (let i = 0; i < n; i++) {
        resetEnv(i, s[i]!);
        envs[i]!.observe(obs, i * d);
      }
      send(obs);
    } else if (op === 2) {
      step(new Int32Array(body.buffer, body.byteOffset, n));
    } else if (op === 3) {
      const i = body.readUInt32LE(0);
      resetEnv(i, body.readUInt32LE(4));
      const one = new Float32Array(d);
      envs[i]!.observe(one, 0);
      send(one);
    } else {
      process.stderr.write(`bad op ${op}\n`);
      process.exit(3);
    }
  }
});
process.stdin.on('end', () => process.exit(0));
