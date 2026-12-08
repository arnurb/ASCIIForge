/**
 * Regenerate the site icons from an engine render of the ASCIIForge mark:
 *   npm run icons
 * Writes public/favicon.svg (real text glyphs). When Playwright is installed
 * it also rasterises public/favicon-32.png and public/apple-touch-icon.png.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { iconSvg } from '../examples/site/icon';

const out = resolve(import.meta.dirname, '../public');
const svg = iconSvg();
writeFileSync(resolve(out, 'favicon.svg'), svg);
console.log('wrote public/favicon.svg');

try {
  // Optional: not a dependency, so it is imported by a name tsc does not resolve.
  type Page = { setContent(html: string): Promise<void>; screenshot(o: { path: string; omitBackground: boolean }): Promise<void>; close(): Promise<void> };
  type Browser = { newPage(o: { viewport: { width: number; height: number } }): Promise<Page>; close(): Promise<void> };
  const pw = 'playwright';
  const { chromium } = (await import(pw)) as { chromium: { launch(): Promise<Browser> } };
  const browser = await chromium.launch();
  for (const [name, px] of [
    ['favicon-32.png', 32],
    ['apple-touch-icon.png', 180],
  ] as const) {
    const page = await browser.newPage({ viewport: { width: px, height: px } });
    await page.setContent(`<style>html,body{margin:0;background:transparent}img{width:${px}px;height:${px}px;display:block}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`);
    await page.screenshot({ path: resolve(out, name), omitBackground: true });
    await page.close();
    console.log(`wrote public/${name}`);
  }
  await browser.close();
} catch (e) {
  console.log('PNG icons skipped (needs playwright):', (e as Error).message.split('\n')[0]);
}
