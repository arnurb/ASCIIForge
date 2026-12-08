import { createOffscreenCanvas } from '../platform/canvas';
import type { Color } from '../core/color';
import { Canvas2DRenderer } from './backends/canvas2d';
import type { CellBuffer } from './cell-buffer';

export interface ImageOptions {
  /** Font size in CSS pixels (the image is drawn at device resolution). Default 14. */
  fontSize?: number;
  fontFamily?: string;
  clearColor?: Color;
}

/**
 * Draw a buffer once onto a canvas that is not on the page: for saving a
 * frame as a PNG or sharing it. Browser only.
 */
export function renderImage(buf: CellBuffer, o: ImageOptions = {}): HTMLCanvasElement {
  const canvas = createOffscreenCanvas(1, 1);
  const r = new Canvas2DRenderer(buf, canvas, { fontSize: o.fontSize ?? 14, fontFamily: o.fontFamily, clearColor: o.clearColor });
  r.present();
  return canvas;
}
