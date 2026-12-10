import { sketch } from '../../src';
import { bricksmithView } from '../sketches/bricksmith';
import type { BrickState, BrickEvent } from '../sketches/bricksmith';
import { pongView } from '../sketches/pong';
import type { PongState } from '../sketches/pong';
import { parseReplay, type Replay, ReplayPlayer } from './player';

/**
 * Agent replay viewer: plays a recorded episode through the real game rules
 * and the real game drawing, with a timeline, the policy's action
 * probabilities and the observation the agent saw. URL parameters:
 *   ?src=<url>     replay to open (default: the first sample)
 *   &step=<n>      start at agent step n
 *   &speed=<x>     playback speed
 *   &autoplay=1    start playing
 *   &clean=1       game only, for slides and screen recording
 */

const BASE = import.meta.env.BASE_URL;
const params = new URLSearchParams(location.search);
if (params.get('clean') === '1') document.body.classList.add('clean');

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const info = $<HTMLParagraphElement>('info');
const nowEl = $<HTMLParagraphElement>('now');
const playBtn = $<HTMLButtonElement>('play');
const speedSel = $<HTMLSelectElement>('speed');
const recordBtn = $<HTMLButtonElement>('record');
const timeline = $<HTMLCanvasElement>('timeline');
const policyEl = $<HTMLDivElement>('policy');
const obsEl = $<HTMLDivElement>('obs');
const sampleSel = $<HTMLSelectElement>('sample');

const handle = sketch({ cols: 80, rows: 45, fontSize: 14, interactive: false, splash: false }, () => {}, $('stage'));
const g = handle.g;
const canvas = $('stage').querySelector('canvas')!;
const drawPong = pongView(g);
const brick = bricksmithView(g);

let player: ReplayPlayer | undefined;
let replay: Replay | undefined;
let sourceUrl = '';
let playing = false;
let speed = Number(params.get('speed') ?? 1) || 1;
let carry = 0;

function setSpeed(x: number) {
  speed = x;
  const opt = [...speedSel.options].find((o) => Number(o.value) === x);
  if (opt) speedSel.value = opt.value;
}
setSpeed(speed);

function setPlaying(on: boolean) {
  playing = on && !!player && !player.done;
  playBtn.textContent = playing ? 'pause' : 'play';
  if (!playing && recorder) stopRecording();
}

function load(rep: Replay, url = '') {
  replay = rep;
  sourceUrl = url;
  brick.reset();
  player = new ReplayPlayer(rep, {
    before: (s) => {
      if (rep.game.startsWith('bricksmith')) alive = brick.before(s as BrickState);
    },
    after: (s, events, dt) => {
      if (rep.game.startsWith('bricksmith')) brick.after(s as BrickState, alive, events as BrickEvent[], dt);
    },
  });
  const t = player.trace;
  const m = rep.meta ?? {};
  const label = (k: string) => (m[k] !== undefined ? `${k} <b>${esc(String(m[k]))}</b>` : '');
  info.innerHTML = [
    `<b>${esc(rep.env_id)}</b> · seed <b>${rep.seed}</b> · ${rep.length} steps · return <b>${fmt(rep.total_reward)}</b>`,
    t.verified
      ? '<span class="badge ok">✓ reproduced exactly</span>'
      : `<span class="badge bad">✗ does not reproduce: got ${fmt(t.total)} over ${t.length} steps${t.endedEarly ? ' (game ended early)' : ''}</span>`,
    [label('policy'), label('run'), label('timesteps'), label('recorded')].filter(Boolean).join(' · '),
  ].join('<br>');
  buildBars(policyEl, rep.action_names ?? player.spec.actions, 'action');
  buildBars(obsEl, player.spec.obsNames, 'obs');
  const start = Number(params.get('step') ?? 0);
  if (start > 0 && url === initialSrc) player.seek(start);
  brick.reset();
  setPlaying(params.get('autoplay') === '1' && url === initialSrc);
  panel(true);
}
let alive: number[] = [];

// --- drawing ---------------------------------------------------------------

g.update = (dt) => {
  if (!player || !playing) return;
  carry += speed;
  while (carry >= 1) {
    carry -= 1;
    if (!player.frame(dt)) {
      setPlaying(false);
      break;
    }
  }
};

g.draw = () => {
  g.clear();
  if (!player || !replay) {
    g.text(2, 2, 'No replay loaded.', g.color('white'));
    return;
  }
  const footer = `REPLAY  step ${player.step}/${player.trace.length}  ${speed}x  return ${fmt(player.total)}`;
  if (replay.game === 'volley') drawPong(player.state as PongState, { names: ['AGENT', 'CPU'], footer });
  else brick.draw(player.state as BrickState, { footer });
};

// --- side panel --------------------------------------------------------------

function buildBars(el: HTMLElement, names: string[], kind: string) {
  el.innerHTML = names
    .map((n, i) => `<span class="name" data-${kind}="${i}">${esc(n)}</span><span class="bar"><i></i></span><span class="val">·</span>`)
    .join('');
}

function setBar(el: HTMLElement, i: number, value: number, text: string, signed: boolean, on = false) {
  const name = el.children[i * 3] as HTMLElement;
  const bar = el.children[i * 3 + 1]!.firstElementChild as HTMLElement;
  const val = el.children[i * 3 + 2] as HTMLElement;
  name.classList.toggle('on', on);
  const v = Math.max(-1, Math.min(1, value));
  if (signed) {
    bar.style.left = `${50 + Math.min(0, v) * 50}%`;
    bar.style.width = `${Math.abs(v) * 50}%`;
  } else {
    bar.style.left = '0';
    bar.style.width = `${Math.max(0, v) * 100}%`;
  }
  val.textContent = text;
}

let lastPanel = 0;
function panel(force = false) {
  const now = performance.now();
  if (!player || !replay || (!force && now - lastPanel < 80)) return;
  lastPanel = now;
  const k = Math.min(player.step, replay.length - 1);
  const a = player.action;
  const names = replay.action_names ?? player.spec.actions;
  const probs = replay.extras?.probs?.[k];
  names.forEach((_, i) => setBar(policyEl, i, probs ? probs[i]! : i === a ? 1 : 0, probs ? probs[i]!.toFixed(2) : i === a ? 'taken' : '', false, i === a));
  const obs = player.observation();
  player.spec.obsNames.forEach((_, i) => setBar(obsEl, i, obs[i]!, obs[i]!.toFixed(2), true));
  const value = replay.extras?.value?.[k];
  nowEl.innerHTML =
    `step <b>${player.step}</b> / ${player.trace.length} · action <b>${a < 0 ? 'built-in CPU' : esc(names[a] ?? String(a))}</b>` +
    ` · last reward <b>${fmt(player.lastReward)}</b> · return <b>${fmt(player.total)}</b>` +
    (value !== undefined ? ` · value <b>${value.toFixed(2)}</b>` : '');
  drawTimeline();
}

function drawTimeline() {
  if (!player || !replay) return;
  const dpr = window.devicePixelRatio || 1;
  const w = timeline.clientWidth;
  const h = timeline.clientHeight;
  if (timeline.width !== w * dpr) {
    timeline.width = w * dpr;
    timeline.height = h * dpr;
  }
  const c = timeline.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  const t = player.trace;
  const n = Math.max(1, t.length);
  const x = (k: number) => (k / n) * (w - 8) + 4;
  const pad = 8;
  const line = (ys: ArrayLike<number>, color: string) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < ys.length; i++) {
      lo = Math.min(lo, ys[i]!);
      hi = Math.max(hi, ys[i]!);
    }
    if (!Number.isFinite(lo)) return;
    if (hi - lo < 1e-9) hi = lo + 1;
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i < ys.length; i++) {
      const y = h - pad - ((ys[i]! - lo) / (hi - lo)) * (h - 2 * pad);
      if (i === 0) c.moveTo(x(i + 1), y);
      else c.lineTo(x(i + 1), y);
    }
    c.stroke();
  };
  // Rewards as ticks along the bottom: up for gains, red for losses.
  for (let i = 0; i < t.length; i++) {
    const r = t.rewards[i]!;
    if (r === 0) continue;
    c.fillStyle = r > 0 ? '#6fcf7f' : '#e2554b';
    c.fillRect(x(i + 1) - 0.5, h - 6, 1.5, 6);
  }
  if (replay.extras?.value) line(replay.extras.value, '#f47230');
  line(t.returns, '#257de0');
  c.fillStyle = '#ecce8c';
  c.fillRect(x(player.step) - 1, 0, 2, h);
}

// --- loading -------------------------------------------------------------------

async function fetchReplay(url: string) {
  info.textContent = `Loading ${url}…`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    load(parseReplay(await res.text()), url);
  } catch (e) {
    info.textContent = `Could not load ${url}: ${(e as Error).message}`;
  }
}

async function loadFile(file: File) {
  try {
    load(parseReplay(await file.text()), '');
    sampleSel.value = '';
  } catch (e) {
    info.textContent = `Could not read ${file.name}: ${(e as Error).message}`;
  }
}

interface Sample {
  file: string;
  title: string;
}
let initialSrc = params.get('src') ?? '';

async function init() {
  let samples: Sample[] = [];
  try {
    samples = (await (await fetch(`${BASE}replays/index.json`)).json()) as Sample[];
  } catch {
    // No samples shipped: the file picker still works.
  }
  sampleSel.innerHTML =
    '<option value="">sample replays…</option>' + samples.map((s) => `<option value="${BASE}replays/${esc(s.file)}">${esc(s.title)}</option>`).join('');
  if (!initialSrc && samples[0]) initialSrc = `${BASE}replays/${samples[0].file}`;
  if (initialSrc) {
    sampleSel.value = initialSrc;
    await fetchReplay(initialSrc);
  } else info.textContent = 'Open a replay file to start.';
}
void init();

// --- controls --------------------------------------------------------------------

function seek(k: number) {
  if (!player) return;
  player.seek(k);
  brick.reset();
  panel(true);
}

playBtn.onclick = () => {
  if (player?.done) seek(0);
  setPlaying(!playing);
};
$('back').onclick = () => player && seek(player.step - 1);
$('fwd').onclick = () => player && seek(player.step + 1);
$('restart').onclick = () => seek(0);
speedSel.onchange = () => setSpeed(Number(speedSel.value));
sampleSel.onchange = () => sampleSel.value && void fetchReplay(sampleSel.value);
$<HTMLInputElement>('file').onchange = (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) void loadFile(f);
};
$('link').onclick = () => {
  if (!player) return;
  const u = new URL(location.href);
  if (sourceUrl) u.searchParams.set('src', sourceUrl);
  u.searchParams.set('step', String(player.step));
  void navigator.clipboard?.writeText(u.href);
  $('link').textContent = 'copied';
  setTimeout(() => ($('link').textContent = 'copy link'), 1200);
};

let dragging = false;
const seekAt = (ev: PointerEvent) => {
  if (!player) return;
  const r = timeline.getBoundingClientRect();
  seek(((ev.clientX - r.left - 4) / (r.width - 8)) * player.trace.length);
};
timeline.onpointerdown = (ev) => {
  dragging = true;
  timeline.setPointerCapture(ev.pointerId);
  seekAt(ev);
};
timeline.onpointermove = (ev) => dragging && seekAt(ev);
timeline.onpointerup = () => (dragging = false);

const speeds = [...speedSel.options].map((o) => Number(o.value));
window.addEventListener('keydown', (e) => {
  if (!player || (e.target as HTMLElement).tagName === 'SELECT') return;
  const n = e.shiftKey ? 10 : 1;
  if (e.code === 'Space') playBtn.click();
  else if (e.code === 'ArrowRight') seek(player.step + n);
  else if (e.code === 'ArrowLeft') seek(player.step - n);
  else if (e.code === 'Home') seek(0);
  else if (e.code === 'BracketRight') setSpeed(speeds[Math.min(speeds.length - 1, speeds.indexOf(speed) + 1)] ?? speed);
  else if (e.code === 'BracketLeft') setSpeed(speeds[Math.max(0, speeds.indexOf(speed) - 1)] ?? speed);
  else return;
  e.preventDefault();
});

document.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
document.addEventListener('dragleave', () => document.body.classList.remove('dragging'));
document.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const f = e.dataTransfer?.files[0];
  if (f) void loadFile(f);
});

// --- video export ------------------------------------------------------------------

let recorder: MediaRecorder | undefined;
let chunks: Blob[] = [];
let recordFrom = 0;

function startRecording() {
  if (!player || typeof MediaRecorder === 'undefined') {
    info.insertAdjacentHTML('beforeend', '<br><span class="badge bad">This browser cannot record video</span>');
    return;
  }
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  recorder = new MediaRecorder(canvas.captureStream(60), type ? { mimeType: type, videoBitsPerSecond: 8_000_000 } : undefined);
  chunks = [];
  recordFrom = player.step;
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: recorder?.mimeType || 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${replay!.game}-seed${replay!.seed}-steps${recordFrom}-${player!.step}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    recorder = undefined;
    recordBtn.setAttribute('aria-pressed', 'false');
    recordBtn.textContent = 'record video';
  };
  recorder.start(250);
  recordBtn.setAttribute('aria-pressed', 'true');
  recordBtn.textContent = 'stop recording';
  if (player.done) seek(0);
  setPlaying(true);
}

function stopRecording() {
  if (recorder?.state === 'recording') recorder.stop();
}

recordBtn.onclick = () => (recorder ? setPlaying(false) : startRecording());

// Keep the panel in step with playback.
const tick = () => {
  if (playing) panel();
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
window.addEventListener('resize', () => panel(true));

// --- helpers -----------------------------------------------------------------------

function fmt(x: number): string {
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// For smoke tests and debugging from the console.
(window as unknown as { replayViewer: unknown }).replayViewer = {
  get player() {
    return player;
  },
  seek,
  setPlaying,
};
