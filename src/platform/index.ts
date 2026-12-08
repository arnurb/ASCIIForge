/**
 * Platform layer: every browser API the engine uses (frames, keyboard,
 * pointer, Web Audio, storage, canvas, network) goes through here, so the rest of the
 * engine is plain TypeScript that also runs headless. A port to another host
 * replaces this folder.
 */
export { createAudioContext, hasAudio, onUserGesture } from './audio';
export { createCanvas, createOffscreenCanvas, pixelRatio } from './canvas';
export { cancelFrame, hasFrames, now, requestFrame } from './frames';
export { defaultTarget, type KeySink, listenKeys } from './keyboard';
export { createPeer, openBroadcast, openSocket, wallClock } from './net';
export { listenPointer, type PointerSink } from './pointer';
export { canvasToBlob, downloadBlob, openTab, shareFile } from './share';
export { defaultStore, type KeyValueStore, MemoryStore } from './storage';
