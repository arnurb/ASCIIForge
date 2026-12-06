import architectureSvg from '../../docs/architecture.svg?url';
import readme from '../../docs/README.md?raw';
import { renderMarkdown } from './markdown';
import { startAnalytics } from '../site/analytics';

startAnalytics('/docs', 'Engine docs');

/**
 * The engine docs page: docs/README.md rendered in the site's style, with the
 * architecture diagram and a table of contents. Links to repository files go
 * to GitHub; in-page anchors stay here.
 */
const REPO = 'https://github.com/arnurb/ASCIIForge/blob/main/';

function resolve(url: string): string {
  if (url === 'architecture.svg') return architectureSvg;
  if (/^(https?:|#|mailto:)/.test(url)) return url;
  // Other relative links point at files in the repository, next to the README.
  return new URL(url, `${REPO}docs/`).href;
}

const { html, headings } = renderMarkdown(readme, resolve);
document.getElementById('doc')!.innerHTML = html;

const toc = document.getElementById('toc')!;
for (const h of headings) {
  if (h.level < 2 || h.level > 3 || h.text === 'Contents') continue;
  const a = document.createElement('a');
  a.href = `#${h.id}`;
  a.textContent = h.level === 2 ? h.text : `  ${h.text}`;
  a.className = `toc-h${h.level}`;
  toc.append(a);
}
// The README's own contents list duplicates the sidebar here.
document.querySelector('#contents + ul')?.remove();
document.getElementById('contents')?.remove();
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
