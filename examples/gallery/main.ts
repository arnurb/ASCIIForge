import { CellBuffer, drawSnapshot, platform, renderImage, rgb, type Snapshot } from '../../src';
import { config } from '../site/config';
import { startAnalytics } from '../site/analytics';
import { type GalleryPhoto, type GallerySort, PhotoGallery, snapOf } from '../site/photos';
import { Album, type Photo } from '../sketches/shutterbyte/album';
import { composePrint, type PrintInfo } from '../sketches/shutterbyte/print';
import { SCENES } from '../sketches/shutterbyte/scenes';

/**
 * The ShutterByte gallery page: approved photos from every player (from
 * Supabase), sorted by the taste-test rating, newest or score; and this
 * browser's own album. Each photo opens as a print with the ASCIIForge mark,
 * ready to share or download.
 */

startAnalytics('/gallery', 'ShutterByte gallery');
const gallery = new PhotoGallery(config);
const list = document.getElementById('gallery-list')!;
const note = document.getElementById('gallery-note')!;
const more = document.getElementById('gallery-more') as HTMLButtonElement;
const tabs = document.getElementById('gallery-tabs')!;
const view = document.getElementById('photo-view') as HTMLDialogElement;
const PAGE = 24;
const MAT = rgb(11, 13, 16);

type Tab = GallerySort | 'mine';
let tab: Tab = gallery.enabled ? 'rating' : 'mine';
let offset = 0;

const sceneName = (id: string) => SCENES.find((s) => s.id === id)?.name ?? id;

function image(snap: Snapshot, fontSize: number): string {
  const buf = new CellBuffer(snap.cols, snap.rows);
  drawSnapshot(buf, snap);
  return renderImage(buf, { fontSize, clearColor: MAT }).toDataURL('image/png');
}

function card(snap: Snapshot, info: PrintInfo, extra: string): HTMLLIElement {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'photo-card';
  const img = document.createElement('img');
  img.alt = `${info.title}, ${info.scene}`;
  img.loading = 'lazy';
  try {
    img.src = image(snap, 5);
  } catch {
    img.alt = 'damaged photo';
  }
  const h = document.createElement('h3');
  h.textContent = info.title;
  const p = document.createElement('p');
  p.textContent = `${info.scene} · score ${info.score}${info.author ? ` · by ${info.author}` : ''}`;
  const r = document.createElement('p');
  r.className = 'photo-rating';
  r.textContent = extra;
  b.append(img, h, p, r);
  b.onclick = () => open(snap, info);
  li.append(b);
  return li;
}

let current: { snap: Snapshot; info: PrintInfo } | undefined;
function printCanvas() {
  return renderImage(composePrint(current!.snap, current!.info), { fontSize: 14, clearColor: MAT });
}
function open(snap: Snapshot, info: PrintInfo) {
  current = { snap, info };
  (document.getElementById('photo-img') as HTMLImageElement).src = printCanvas().toDataURL('image/png');
  document.getElementById('photo-caption')!.textContent = `${info.title} · ${info.scene} · score ${info.score}${info.rating !== undefined ? ` · rating ${Math.round(info.rating)} from ${info.votes} picks` : ''}`;
  view.showModal();
}
const fileName = () => `shutterbyte-${current!.info.scene.toLowerCase()}-${current!.info.score}.png`;
document.getElementById('photo-share')!.onclick = async () => {
  if (!current) return;
  const blob = await platform.canvasToBlob(printCanvas());
  await platform.shareFile(blob, fileName(), `${current.info.title}, made with ASCIIForge`);
};
document.getElementById('photo-download')!.onclick = async () => {
  if (!current) return;
  platform.downloadBlob(await platform.canvasToBlob(printCanvas()), fileName());
};
document.getElementById('photo-close')!.onclick = () => view.close();

const remoteInfo = (p: GalleryPhoto): PrintInfo => ({ title: p.title, scene: sceneName(p.scene), score: p.score, parts: p.parts, author: p.author || undefined, rating: p.rating, votes: p.votes });
const localInfo = (p: Photo): PrintInfo => ({ title: p.title, scene: sceneName(p.scene), score: p.score, parts: p.parts, author: p.author });

async function load(reset: boolean) {
  if (reset) {
    offset = 0;
    list.replaceChildren();
  }
  more.hidden = true;
  if (tab === 'mine') {
    const album = new Album();
    note.textContent = album.photos.length ? 'the photos in this browser; send one to the shared gallery from the album in the game (U)' : 'No photos in this browser yet. Play ShutterByte and keep a few.';
    for (const p of album.photos) {
      const st = p.remote ? (p.remote.status === 'pending' ? 'sent, waiting for review' : p.remote.status) : 'only in this browser';
      list.append(card(p.snap, localInfo(p), st));
    }
    return;
  }
  note.textContent = 'loading...';
  try {
    const rows = await gallery.list(tab, PAGE, offset);
    offset += rows.length;
    note.textContent = rows.length || offset ? 'every photo here was reviewed before it appeared; ratings come from players\' picks in the taste test' : 'No photos yet. Be the first: play, keep a photo, and send it from the album.';
    for (const r of rows) list.append(card(snapOf(r), remoteInfo(r), `rating ${Math.round(r.rating)} · ${r.votes} picks`));
    more.hidden = rows.length < PAGE;
  } catch (e) {
    note.textContent = `Could not load the gallery: ${(e as Error).message}`;
  }
}
more.onclick = () => void load(false);

const TABS: [Tab, string][] = [
  ['rating', 'top rated'],
  ['new', 'newest'],
  ['score', 'highest score'],
  ['mine', 'your photos'],
];
for (const [id, label] of TABS) {
  if (id !== 'mine' && !gallery.enabled) continue;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tool-button';
  b.textContent = `[ ${label} ]`;
  b.onclick = () => {
    tab = id;
    for (const x of tabs.children) x.classList.toggle('active', x === b);
    void load(true);
  };
  if (id === tab) b.classList.add('active');
  tabs.append(b);
}
if (!gallery.enabled) note.textContent = 'The shared gallery is not set up on this build; showing the photos in this browser.';
void load(true);
