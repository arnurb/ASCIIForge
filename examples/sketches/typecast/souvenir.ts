import { DotFont, type PrintLine, paginate, renderFanfold, toEscP, toPlainText } from '../../../src';

/**
 * The souvenir view: the recap printed as dots on green-bar fanfold paper,
 * over the game, with buttons to print it on any printer (one page per
 * sheet; print CSS hides the rest of the page), save it as one tall image to
 * share, or save it as plain text or ESC/P bytes for a real dot-matrix printer.
 * Browser only.
 */

const STYLE_ID = 'typecast-souvenir-style';
const CSS = `
.tc-souvenir { position: fixed; inset: 0; z-index: 50; overflow: auto; background: rgba(8, 10, 12, 0.92); padding: 56px 16px 32px; }
.tc-souvenir .tc-bar { position: fixed; top: 0; left: 0; right: 0; display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; padding: 10px; background: #0b0d10; border-bottom: 1px solid #2a3038; z-index: 51; }
.tc-souvenir button { font: 14px/1.2 Menlo, Consolas, monospace; color: #d7dde4; background: #141a20; border: 1px solid #46545f; padding: 6px 10px; cursor: pointer; }
.tc-souvenir button:hover { color: #7ee787; border-color: #7ee787; }
.tc-souvenir .tc-note { color: #7d8794; font: 12px/1.4 Menlo, Consolas, monospace; text-align: center; max-width: 760px; margin: 0 auto 12px; }
.tc-souvenir .tc-sheets { display: flex; flex-direction: column; align-items: center; }
.tc-souvenir img { display: block; width: min(760px, 100%); height: auto; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.6); }
@media print {
  @page { size: letter; margin: 0.2in; }
  body > *:not(.tc-souvenir) { display: none !important; }
  .tc-souvenir { position: static; background: none; padding: 0; overflow: visible; }
  .tc-souvenir .tc-bar, .tc-souvenir .tc-note { display: none; }
  .tc-souvenir img { width: 100%; max-height: 10.5in; object-fit: contain; box-shadow: none; break-after: page; page-break-after: always; }
}`;

function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

let font: DotFont | undefined;

/** Render the recap and open the souvenir view. onClose runs when it is closed. */
export function openSouvenir(lines: PrintLine[], fileBase: string, seed: number, onClose: () => void): void {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
  }
  font ??= new DotFont();
  const pages = paginate(lines);
  const sheets = renderFanfold(pages, font, {}, { dpi: 200, seed });

  const root = document.createElement('div');
  root.className = 'tc-souvenir';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Match souvenir');
  const bar = document.createElement('div');
  bar.className = 'tc-bar';
  const note = document.createElement('p');
  note.className = 'tc-note';
  note.textContent =
    'Print uses one sheet per fanfold page (turn on "background graphics" for the green bars). ' +
    'Own a dot-matrix printer? Save the .prn and send it raw: lp -o raw typecast.prn (Mac, Linux) or copy /b typecast.prn LPT1 (Windows).';
  const list = document.createElement('div');
  list.className = 'tc-sheets';
  for (const c of sheets) {
    const img = document.createElement('img');
    img.src = c.toDataURL('image/png');
    img.alt = 'Match recap printed in dots on fanfold paper';
    list.append(img);
  }

  const close = () => {
    root.remove();
    removeEventListener('keydown', onKey, true);
    onClose();
  };
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
  };
  addEventListener('keydown', onKey, true);

  const button = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', fn);
    bar.append(b);
    return b;
  };
  button('[ print ]', () => print());
  button('[ save image ]', () => {
    const [strip] = renderFanfold(pages, font!, {}, { dpi: 150, seed }, true);
    strip!.toBlob((blob) => blob && download(`${fileBase}.png`, blob, 'image/png'));
  });
  button('[ save .txt ]', () => download(`${fileBase}.txt`, toPlainText(pages), 'text/plain'));
  button('[ save .prn for dot-matrix ]', () => download(`${fileBase}.prn`, toEscP(pages) as Uint8Array<ArrayBuffer>, 'application/octet-stream'));
  button('[ close ]', close).focus();

  root.append(bar, note, list);
  document.body.append(root);
}
