/**
 * Write community/<id>/preview.txt, the ASCII screenshot shown on gallery tiles:
 * runs the game headless for a few seconds (with keys from --keys if given)
 * and saves the frame as text.
 *
 *   npm run community:preview -- <id> [seconds]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gameOptions, headless, isGamePackage, validateManifest } from 'asciiforge';

export async function previewText(id: string, seconds = 3): Promise<string> {
  const dir = resolve(__dirname, '..', 'community', id);
  const check = validateManifest(JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8')));
  if (!check.ok) throw new Error(`community/${id}/manifest.json:\n  ${check.errors.join('\n  ')}`);
  const pkg: unknown = (await import(resolve(dir, 'game.ts'))).default;
  if (!isGamePackage(pkg)) throw new Error(`community/${id}/game.ts must export default defineGame(...)`);
  const { loop, renderer } = headless(gameOptions(check.manifest, pkg), pkg.setup);
  loop.step(Math.round(seconds * 60));
  return renderer.text.replace(/[ \t]+$/gm, '');
}

const [id, seconds] = process.argv.slice(2);
if (id && !process.env.VITEST) {
  const text = await previewText(id, seconds ? Number(seconds) : undefined);
  writeFileSync(resolve(__dirname, '..', 'community', id, 'preview.txt'), `${text}\n`);
  console.log(text);
  console.log(`wrote community/${id}/preview.txt`);
}
