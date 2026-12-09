# Agent guide

Aloft is a personal offline games PWA. Phase 1 is the shell, the stats log, and Parity. Later work adds games and a dashboard beside that, often in parallel. Stay inside your folder.

## Ownership

| Path | Who edits it |
| --- | --- |
| `src/games/<id>/**` | The agent building that game. Do not edit other ids. |
| `src/games/registry.ts` | Append one import and one array entry at the end. Do not reorder or restyle. |
| `src/games/types.ts` | The shell contract. Change it only if every game must change. |
| `src/stats/**` | Shared log. Add optional behavior with a schema migration. Do not rename stored fields. |
| `src/shell/**`, `src/App.tsx`, `src/index.css` | Shell. A dashboard may add the `/stats` route (one line in `App.tsx`) and a quiet home-footer link. Do not redesign the home screen. |
| `src/dashboard/**` | Stats dashboard, when it exists. Read stats; do not invent a second database. |
| `vite.config.ts`, `vercel.ts`, `public/` | Shared. Do not replace icons or turn the service worker into `autoUpdate`. |

Parity (`src/games/parity`) is the reference game. Leave it in the registry unless you are told to remove it.

## Add a game

1. Folder `src/games/<id>/`. `<id>` is kebab-case, permanent, and used as both `/play/<id>` and `gameId`.
2. `payload.ts` — the move type, the id constant, and a module augmentation:

```ts
export const setGameId = "set" as const;

export interface SetMovePayload {
  /** Cards on the board. Each card is [color, shape, count, shading], values 0–2. */
  board: [number, number, number, number][];
  /** Three cards claimed, or null for a "no set" call. */
  claim: [number, number, number, number][] | null;
}

declare module "#aloft/stats-payloads" {
  interface GameMovePayloads {
    set: SetMovePayload;
  }
}
```

Zetamac moves look like `{ op: "add" | "sub" | "mul" | "div"; a: number; b: number; answer: number; expected: number }`. Session `meta` can hold `{ seconds: 120, operations: ["add", "sub", "mul", "div"] }`.

3. `index.ts` exports a `GameModule`. Lazy-load the screen: `component: lazy(() => import("./SetGame"))`.
4. Append to `gameRegistry`. One line, at the end.
5. CSS module only. Use the tokens in `src/index.css` (see below and `docs/design.md`). No global element selectors. No extra font downloads, and no CDN fonts — the two families are already self-hosted.
6. Touch targets at least 44px, a visible focus ring, and the keys you support printed on the controls. Escape already returns home from the shell. Do not call the network.

## Recording play

Import from `src/stats`, not from `src/stats/db`.

- `useGameSession(gameId, meta)` starts when the screen mounts and ends on unmount. Call `endSession()` when the round finishes so the duration is not "until they hit Home".
- `{ autostart: false }` plus `begin()` when the player starts a deal or a sprint. Prefer this when there is a menu, so an unplayed screen does not create a session.
- `recordMove({ at: nowEpochMs(), durationMs, correct, payload })`. `durationMs` is the monotonic gap between showing the position and the answer. `correct` is `null` only when the action is not scored.
- `meta` and `payload` must be JSON (no `undefined`, `NaN`, or `Infinity`).

Strict Mode in `npm run dev` may leave one extra, already-ended session when autostart is on. Do not "fix" that by weakening the hook. Production runs the effect once.

Reads for a dashboard:

- `listSessions`, `listMoves`, `getSessionMoves`, `countSessions`, `countMoves`
- `isGameMove(move, "set")` narrows `payload`
- `exportStatsJson()` and `importStats(data, { mode })` are the backup format (`aloft-stats` version 1). Wire buttons to those. Do not add a second file shape.

A new IndexedDB index requires a bump of `STATS_DB_VERSION` and an `if (oldVersion < N)` branch in `src/stats/db.ts`, plus a test. Personal data volumes can filter `correct` in memory until that hurts.

`requestPersistentStorage()` already runs at startup. Do not block rendering on it.

## Dashboard

`src/dashboard/` is the `/stats` route. It reads `listSessions`, `listMoves`, and the JSON backup helpers. It does not open IndexedDB itself.

A game can attach stats without the dashboard importing that game's rules. Set optional `stats` on the `GameModule`:

```ts
stats: {
  analyzers: [parityCalls],
  view: lazy(() => import("./ParityStats")),
}
```

An analyzer is `{ id, title, description?, analyze({ sessions, moves }) }`. Return `null` when there is nothing to show, or `{ metrics, rows, note }` and the dashboard lays it out. Parity (`src/games/parity/stats.ts`) is the reference.

Built-in analyzers still run for `set` (`set-patterns`) and `zetamac` (`zetamac-facts`) until the game registers an analyzer with that same id. They read the logged payload and render nothing when no move matches. Do not add Set or Zetamac payload types in `src/stats/payloads.ts`.

## Tokens

New UI reads the variables in `src/index.css`. Do not hardcode hex for chrome, text, or feedback. `--amber`, `--amber-2`, and `--amber-ink` are aliases of the accent tokens so older games keep working. Prefer the names on the left.

| Token | Use |
| --- | --- |
| `--bg`, `--bg-2`, `--bg-sunken` | Page, card, and inset surfaces. Light periwinkle by default. |
| `--ink`, `--ink-soft`, `--ink-faint` | Text. All three meet WCAG AA on `--bg` and `--bg-2`. |
| `--line` | Hairline borders and dividers. |
| `--accent`, `--accent-2` | Periwinkle actions and a second periwinkle for charts and highlights. Both are dark enough to use as text on `--bg`. |
| `--accent-ink` | Label on an `--accent` fill. |
| `--accent-soft` | Tinted wash behind a selected control. |
| `--good`, `--bad` | Correct and incorrect. Teal and terracotta, different lightness, not alarm red. |
| `--good-soft`, `--bad-soft` | Washes behind that feedback. Pair the color with a word or an icon. Hue is not the only signal. |
| `--set-red`, `--set-green`, `--set-purple`, `--set-paper` | Set's three symbol colors and the card paper. Red and purple stay the familiar hues. Green is bluer so it does not collapse into red for common color-vision deficiencies. |
| `--font-display`, `--font-body` | Newsreader for titles, Figtree for UI. |
| `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-pill`, `--radius` | Corners. `--radius` is the large card radius. |
| `--space-1` … `--space-7` | 0.25rem through 3.5rem. |
| `--shadow-sm`, `--shadow` | Resting edge and lifted card. |
| `--ease-out`, `--duration`, `--duration-slow` | Short motion. `prefers-reduced-motion: reduce` already turns animation and transitions off. |
| `--max` | Home column width. |

A dark palette overrides the same names under `prefers-color-scheme: dark`. Do not add a toggle.

## Checks

`npm test`, `npm run lint`, and `npm run build` should pass before you finish. If you changed caching, routing, or anything that must work with no network, also run `npm run test:offline` (Playwright Chromium).

Keep the home bundle small: lazy-load game screens, and do not add a UI framework for one game.
