/** Device pixels per CSS pixel; 1 outside a browser. */
export function pixelRatio(): number {
  return typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
}

/** A new canvas with the engine's class, appended to `parent` (the page body by default). */
export function createCanvas(parent?: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'asciiforge';
  (parent ?? document.body).appendChild(canvas);
  return canvas;
}

/** A canvas that is not on the page, for drawing images to save or print. */
export function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
