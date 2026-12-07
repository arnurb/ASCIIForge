/** Messages the sandboxed game frame sends to the player page. Nothing is ever sent the other way. */
export type FrameMessage =
  | { type: 'asciiforge:size'; width: number; height: number }
  | { type: 'asciiforge:exit' }
  | { type: 'asciiforge:error'; message: string };

/**
 * True when community code may run here: inside a frame with an opaque origin
 * ("null"), which only a sandbox without allow-same-origin gives. The local dev
 * server is the exception (Vite refuses module requests from opaque origins),
 * and the player page then frames it with allow-same-origin.
 */
export function isSandboxed(origin: string, framed: boolean, dev = false): boolean {
  return framed && (origin === 'null' || dev);
}

/**
 * Read a message from the frame. The page checks the sender is its own frame
 * first; this then accepts only the known shapes with sane values.
 */
export function readFrameMessage(data: unknown): FrameMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m.type) {
    case 'asciiforge:exit':
      return { type: 'asciiforge:exit' };
    case 'asciiforge:size': {
      const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 50 && n <= 8000;
      return ok(m.width) && ok(m.height) ? { type: 'asciiforge:size', width: m.width, height: m.height } : null;
    }
    case 'asciiforge:error':
      return typeof m.message === 'string' ? { type: 'asciiforge:error', message: m.message.slice(0, 200) } : null;
    default:
      return null;
  }
}
