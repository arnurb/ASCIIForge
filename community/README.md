# Community games

Games made by players with ASCIIForge. Each one lives in its own folder here,
is reviewed and approved by the maintainer, and then appears in the
[community gallery](https://arnurb.github.io/ASCIIForge/examples/community.html)
and on the landing page.

## Make a game

1. Fork the repository, then `npm install`.
2. Copy `community/letterfall/` to `community/<id>/`. The id is lowercase
   letters, digits and dashes (2 to 32 long), and must not be taken.
3. Edit `manifest.json`:

   | field | |
   | --- | --- |
   | `id` | same as the folder name |
   | `title` | up to 40 characters |
   | `blurb` | one or two sentences for the tile, up to 280 |
   | `author` | how you want to be shown |
   | `authorUrl` | optional `https://` link, such as your GitHub profile |
   | `credits` | `[{ "role": "Design", "names": ["you"] }, ...]`, up to 12 lines: credit everyone who helped (design, code, art, music, testing) |
   | `controls` | optional short hint shown under the game |
   | `cols`, `rows` | optional grid size, 20-160 by 10-90 (default 80 by 45) |
   | `license` | `"MIT"` |

4. Write the game in `game.ts`. Its default export is `defineGame(setup)`,
   where `setup` is the same function `sketch()` takes:

   ```ts
   import { PauseMenu, defineGame } from 'asciiforge';

   export default defineGame((g) => {
     const pause = new PauseMenu({ cols: g.cols, rows: g.rows, credits: g.credits });
     g.update = (dt) => { /* move things */ };
     g.draw = () => { g.clear(); g.text(2, 2, 'hello', g.color('yellow')); pause.draw(g.buffer); };
   });
   ```

   The [engine docs](https://arnurb.github.io/ASCIIForge/examples/docs.html)
   cover drawing, input, sound, physics, lighting, UI and the rest. Use the
   shared `PauseMenu` with `credits: g.credits` so your credits show in game.
   You can split code over more `.ts` files in your folder.
5. `npm run dev`, then open
   `http://localhost:5173/examples/community-play.html?game=<id>` to play.
6. `npm run community:preview -- <id>` writes `preview.txt`, the ASCII
   screenshot on your gallery tile (run it headless for N seconds with
   `-- <id> N`). You can also edit it by hand.
7. `npm test`, then open a pull request titled `Community game: <title>`
   with the [community game template](../.github/PULL_REQUEST_TEMPLATE/community-game.md).

## Rules

`tests/community.test.ts` checks these on every pull request:

- Only files in your own folder: `manifest.json`, `game.ts`, other `.ts`
  files, `preview.txt` and `README.md`. 256 KB at most.
- Import the engine only as `'asciiforge'`, and other code only from your own
  folder. No npm packages.
- No network, storage, `eval`, dynamic `import()`, popups, navigation,
  writing HTML, workers, or reaching for `window`, `document`, `parent` or
  `top`. Use the engine's input, sound and drawing instead.
- The game runs headless for ten seconds without throwing.

And these are checked by the maintainer in review:

- It is your own work, everyone who helped is credited, and it uses no
  trademarked names, characters or art from other games.
- It is suitable for all ages, and plays well enough to be fun.

## How community games are kept safe

Community code never runs as part of the site itself:

- Galleries and the landing page show only the manifest and `preview.txt`, as
  plain text. No game code runs there.
- The player page (`examples/community-play.html`) loads the game in an iframe
  with `sandbox="allow-scripts"` and no `allow-same-origin`. The game gets an
  opaque origin, so it cannot read the site's storage, likes, admin session or
  page, open popups, or navigate the page.
- The frame page (`examples/community-frame.html`) has a Content Security
  Policy with `connect-src 'none'`: no network requests at all. It refuses to
  load any game unless it really is in an opaque-origin frame.
- The game can only send the player page three messages (its size, exit,
  an error), which the page checks before acting on.
- Likes and play counts for community games use ids prefixed `cg-`, handled
  by the player page, never by the game.

## Reviewing a submission (maintainer)

The admin page lists open `Community game:` pull requests.

1. Check **Files changed** first: only `community/<id>/`. The
   *Community game check* workflow fails otherwise. Do not run a pull request
   locally that changes `package.json`, configs, scripts or workflows.
2. Approve the CI run if GitHub asks (first-time contributors), and wait for
   tests to pass.
3. Read `game.ts` and the manifest, check the credits and the rules above.
4. Play it: `git fetch origin pull/<n>/head:review-<n> && git checkout review-<n> && npm run dev`.
5. Merge to publish (Pages deploys it), or ask for changes, or close.

To take a game down, delete its folder on main.
