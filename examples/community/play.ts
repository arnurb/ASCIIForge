import { formatCredits } from '../../src';
import { likes, startAnalytics, trackPlay } from '../site/analytics';
import { likeButton } from '../site/likes';
import { readFrameMessage } from './protocol';
import { findCommunity, statsId } from './registry';

/**
 * The player page for one community game. This page is trusted site code; the
 * game itself runs in the iframe, sandboxed with an opaque origin (see
 * community-frame.html), and can only talk to this page with the three
 * messages in protocol.ts.
 */

const id = new URLSearchParams(location.search).get('game');
const entry = findCommunity(id);
const $ = (x: string) => document.getElementById(x)!;
const frame = $('game') as HTMLIFrameElement;

if (!entry) {
  $('title').textContent = '/ not found';
  frame.parentElement!.replaceChildren(Object.assign(document.createElement('p'), { className: 'frame-error', textContent: `No community game called "${id ?? ''}".` }));
} else {
  const m = entry.manifest;
  document.title = `${m.title} · ASCIIForge community`;
  $('title').textContent = `/ ${m.title}`;
  startAnalytics(`/community/${m.id}`, m.title);
  trackPlay(statsId(m.id));
  const like = likeButton(likes(), statsId(m.id), m.title);
  if (like) {
    $('like-slot').append(like);
    void likes().load();
  }

  const byline = $('byline');
  byline.append('by ');
  if (m.authorUrl) {
    const a = Object.assign(document.createElement('a'), { href: m.authorUrl, textContent: m.author, rel: 'nofollow ugc noopener noreferrer', target: '_blank' });
    byline.append(a);
  } else byline.append(m.author);
  $('controls').textContent = m.controls ?? '';
  $('credits').textContent = formatCredits(m.credits).join('\n');
  ($('source') as HTMLAnchorElement).href = `https://github.com/arnurb/ASCIIForge/tree/main/community/${m.id}`;

  // The sandbox: scripts only. No same-origin access, popups, top navigation,
  // forms or modals. The local dev server needs same-origin to serve modules.
  frame.setAttribute('sandbox', import.meta.env.DEV ? 'allow-scripts allow-same-origin' : 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('allow', 'autoplay');
  // Fill the width, but never taller than the window (minus the header and info).
  const shape = (w: number, h: number) => {
    frame.style.aspectRatio = `${w} / ${h}`;
    frame.style.width = `min(100%, calc((100vh - 150px) * ${w / h}))`;
  };
  shape((m.cols ?? 80) * 0.6, (m.rows ?? 45) * 1.2);
  frame.src = `./community-frame.html?game=${encodeURIComponent(m.id)}`;
  frame.addEventListener('load', () => frame.focus());

  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow) return;
    const msg = readFrameMessage(e.data);
    if (msg?.type === 'asciiforge:size') shape(msg.width, msg.height);
    if (msg?.type === 'asciiforge:exit') location.href = './community.html';
  });
}
