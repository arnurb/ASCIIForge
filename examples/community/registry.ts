import { type GameManifest, validateManifest } from '../../src';

/**
 * The community games in community/<id>/, as data only: manifests and
 * preview text. Nothing here imports a game's code, so galleries and the
 * landing page never run it. Only the sandboxed frame (frame.ts) loads games.
 */

export interface CommunityEntry {
  manifest: GameManifest;
  /** Optional ASCII screenshot (community/<id>/preview.txt), shown as text. */
  preview?: string;
}

const manifests = import.meta.glob<unknown>('../../community/*/manifest.json', { eager: true, import: 'default' });
const previews = import.meta.glob<string>('../../community/*/preview.txt', { eager: true, query: '?raw', import: 'default' });

const folder = (path: string) => path.split('/').at(-2)!;

/** Item id used for likes and play counts, kept apart from built-in game ids. */
export const statsId = (id: string) => `cg-${id}`;

/** Every valid community game, sorted by title. Invalid manifests are left out (tests fail on them). */
export const community: CommunityEntry[] = Object.entries(manifests)
  .flatMap(([path, data]) => {
    const check = validateManifest(data);
    if (!check.ok || check.manifest.id !== folder(path)) return [];
    const preview = Object.entries(previews).find(([p]) => folder(p) === folder(path))?.[1];
    return [{ manifest: check.manifest, preview }];
  })
  .sort((a, b) => a.manifest.title.localeCompare(b.manifest.title));

export const findCommunity = (id: string | null) => community.find((e) => e.manifest.id === id);
