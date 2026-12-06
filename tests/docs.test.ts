import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inline, renderMarkdown, slug } from '../examples/docs/markdown';
import { LAYERS } from './layers';

const readme = readFileSync(resolve(__dirname, '../docs/README.md'), 'utf8');

describe('engine docs page', () => {
  it('renders the Markdown the docs use', () => {
    const { html, headings } = renderMarkdown(
      '# Title\n\nSome **bold** and `a < b` [link](#x).\n\n- one\n- two\n\n1. first\n\n| A | B |\n| --- | --- |\n| `x` | y |\n\n```ts\nconst a = 1 < 2;\n```\n\n![alt](pic.svg)',
      (u) => (u === 'pic.svg' ? '/assets/pic.svg' : u),
    );
    expect(headings).toEqual([{ level: 1, text: 'Title', id: 'title' }]);
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code>a &lt; b</code>');
    expect(html).toContain('<a href="#x">link</a>');
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>');
    expect(html).toContain('<ol><li>first</li></ol>');
    expect(html).toContain('<th>A</th>');
    expect(html).toContain('<td><code>x</code></td>');
    expect(html).toContain('<pre data-lang="ts"><code>const a = 1 &lt; 2;</code></pre>');
    expect(html).toContain('<img src="/assets/pic.svg" alt="alt">');
  });

  it('escapes HTML', () => {
    expect(inline('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
  });

  it('makes GitHub-style heading ids', () => {
    expect(slug('Rules and adding a module')).toBe('rules-and-adding-a-module');
    expect(slug('platform (layer 0)')).toBe('platform-layer-0');
  });

  it('every in-page link in the docs points at a heading', () => {
    const { headings } = renderMarkdown(readme);
    const ids = new Set(headings.map((h) => h.id));
    const anchors = [...readme.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(anchors.length).toBeGreaterThan(3);
    for (const a of anchors) expect(ids, a).toContain(a);
  });

  it('documents every engine module', () => {
    for (const m of Object.keys(LAYERS)) expect(readme, m).toMatch(new RegExp(`### [^\\n]*\\b${m}\\b`));
  });
});
