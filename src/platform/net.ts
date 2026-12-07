/**
 * Network APIs the net module uses: WebSocket (signaling servers),
 * BroadcastChannel (two tabs on one machine) and WebRTC (peer to peer data
 * channels). Each returns undefined where the host has no such API, so the
 * net module can fall back or run headless.
 */

/** Open a WebSocket, or undefined outside a browser. */
export function openSocket(url: string): WebSocket | undefined {
  return typeof WebSocket === 'undefined' ? undefined : new WebSocket(url);
}

/** A same-origin channel between tabs, or undefined where unsupported. */
export function openBroadcast(name: string): BroadcastChannel | undefined {
  return typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(name);
}

/** A WebRTC peer connection, or undefined where WebRTC is missing. */
export function createPeer(config: RTCConfiguration): RTCPeerConnection | undefined {
  return typeof RTCPeerConnection === 'undefined' ? undefined : new RTCPeerConnection(config);
}

/** Wall-clock milliseconds since the epoch. */
export function wallClock(): number {
  return Date.now();
}
