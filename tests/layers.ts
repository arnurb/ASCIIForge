/** The layer of each engine module (see docs/README.md). Lower layers never import higher ones. */
export const LAYERS: Record<string, number> = {
  platform: 0,
  core: 1,
  assets: 2,
  render: 3,
  input: 3,
  audio: 3,
  physics: 3,
  scene: 4,
  particles: 4,
  ui: 4,
  nav: 4,
  gameplay: 4,
  light: 4,
  kits: 5,
  app: 6,
  tools: 6,
};
