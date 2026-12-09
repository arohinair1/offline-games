# Aloft

Games for the hours with no wifi. Aloft is an installable PWA: after one online visit it loads from a service worker, and every score stays in IndexedDB on the device.

This is the shell. Parity is a small reference game that proves the contract. Set and a timed arithmetic sprint plug in beside it. Stats live at `/stats`.

## Run

```bash
npm install
npm run dev
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server. The service worker is off in dev. |
| `npm test` | Unit tests (Vitest, jsdom, fake-indexeddb). |
| `npm run lint` | ESLint. |
| `npm run build` | Typecheck and production build into `dist/`. |
| `npm run preview` | Serve `dist/` locally. |
| `npm run test:offline` | Build, install the service worker, then load and play with the network off. Needs Playwright's Chromium (`npx playwright install chromium`). |
| `npm run icons` | Regenerate the PWA icons in `public/icons/`. |

## Architecture

```
src/
  App.tsx                 routes: /, /play/:gameId, /stats
  shell/                  home, game frame, update prompt
  games/registry.ts       one import and one array line per game
  games/<id>/             that game, and nothing else
  stats/                  IndexedDB log, queries, JSON backup, session hook
  dashboard/              /stats. Reads the log. Games may set GameModule.stats
```

The shell renders whatever is in the registry. A game does not add routes or touch another game's folder. Shared UI tokens live as CSS variables in `src/index.css`. Games style themselves with CSS modules.

Vercel serves the Vite build as a static SPA. `vercel.ts` rewrites unknown paths to `index.html` so `/play/parity` and `/stats` work on refresh. Real files (`/sw.js`, `/assets/*`, icons) are still served as files.

## Dashboard

Open `/stats` on the device. Totals, sessions over time, recent moves, and a per-game score trend come from the log. Export downloads the JSON backup below. Import merges that file into the device, or replaces the local log.

Parity registers `stats.analyzers` on its game module (`src/games/parity/stats.ts`). Set and Zetamac analysis ships with the dashboard and stays blank until those moves exist. A game replaces a built-in by shipping an analyzer with the same id (`set-patterns`, `zetamac-facts`). See `AGENTS.md`.

## Add a game

1. Create `src/games/<id>/` with a kebab-case id (`set`, `zetamac`). That id is permanent: it is the route and the stats `gameId`.
2. Export a `GameModule` from `src/games/<id>/index.ts`: `id`, `name`, `description`, an icon component, and a `lazy()` component.
3. Augment `GameMovePayloads` in that folder (see `src/games/parity/payload.ts`) so moves are typed.
4. Append one import and one array entry at the **end** of `src/games/registry.ts`. Do not reorder existing lines.
5. Record play through `useGameSession` or the functions in `src/stats`. Do not open IndexedDB yourself.

Parity is the reference for timing, keyboard and touch input, and session start/end. Copy its shape, not its rules.

New static files under `src/` or `public/` are precached by the existing service worker globs. Do not load fonts, images, or APIs from the network. The app has to run with the radio off.

## Stats log

Database `aloft`, schema version 1 (`src/stats/db.ts`).

- A **session** is one sitting: `id`, `gameId`, `startedAt`, `endedAt`, `durationMs`, and JSON `meta` (deal size, sprint length, and so on).
- A **move** is one action: `sessionId`, `gameId`, `at` (epoch ms, fractional when the clock allows), `durationMs` (monotonic time from stimulus to answer), `correct` (`true`, `false`, or `null` if it is not scored), and a JSON `payload`.

`at` comes from `nowEpochMs()` (`performance.timeOrigin + performance.now()`). `durationMs` should be a `performance.now()` delta so a paused device clock cannot shrink a move.

```ts
const { recordMove, endSession } = useGameSession("parity", { rounds: 8 });
await recordMove({
  at: nowEpochMs(),
  durationMs, // performance.now() at answer, minus performance.now() when the number appeared
  correct,
  payload: { n, choice },
});
await endSession();
```

`useGameSession` starts on mount and ends on unmount. Pass `{ autostart: false }` and call `begin()` from the button that actually starts play. In development, React Strict Mode can write one extra session that ends immediately. Production does not.

Queries, all indexed:

- `listSessions({ gameId, from, to, limit, order })` — time field is `startedAt`. Newest first by default.
- `listMoves({ gameId, sessionId, from, to, correct, limit, order })` — time field is `at`.
- `getSessionMoves(sessionId)` — that session, oldest first.
- `countSessions` / `countMoves` — full-store counts are a direct `IDB` count.

`from` and `to` are inclusive epoch milliseconds. Writes only accept game ids that have augmented `GameMovePayloads`. Reads take any string, so a backup can include a game this build does not know.

On startup the app calls `navigator.storage.persist()` when it exists. iOS often refuses. The log still works until the browser evicts storage; export is the backup.

### JSON backup

`exportStats()` / `exportStatsJson()` and `importStats(data, { mode: "merge" | "replace" })`.

```json
{
  "format": "aloft-stats",
  "formatVersion": 1,
  "exportedAt": 0,
  "schemaVersion": 1,
  "sessions": [],
  "moves": []
}
```

`formatVersion` is the file contract. This build reads version 1 only. The dashboard should download and upload this document, not a second shape. `merge` upserts by id. `replace` clears local sessions and moves, then writes the file. A move whose session is missing, or whose `gameId` disagrees with that session, is rejected and the transaction rolls back.

Schema changes bump `STATS_DB_VERSION` and add an `if (oldVersion < N)` block in `src/stats/db.ts`. Do not change what an existing field means without a backfill in that block.

## Offline

`vite-plugin-pwa` generates `sw.js`, precaches the built assets (JS, CSS, HTML, icons, fonts), and falls back to `index.html` for navigations. The in-app prompt appears when a new service worker is waiting; **Update** calls `skipWaiting` and reloads. **Later** dismisses it. The first install also shows a short "Ready for offline play" note.

Add to Home Screen on a phone for a standalone icon. The manifest is `Aloft`, `display: standalone`, theme `#f3f5fb`. The page also follows a dark `prefers-color-scheme`. See `docs/design.md`.

## Deploy

Connect the repo to Vercel. The project is a Vite static site (`vercel.ts`: build `npm run build`, output `dist`). No environment variables. Client routes are rewritten to `index.html`.
