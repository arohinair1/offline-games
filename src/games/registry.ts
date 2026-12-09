import type { GameModule } from "./types";
import { parityGame } from "./parity";
import { zetamacGame } from "./zetamac";
import { setGame } from "./set";

/**
 * Games on the home screen, in display order.
 *
 * To add a game: import its module and append ONE element at the end of this
 * array. Do not reorder or edit existing lines — parallel game PRs should
 * touch only their own folder and this tail.
 */
export const gameRegistry: readonly GameModule[] = Object.freeze([
  parityGame,
  zetamacGame,
  setGame,
]);

const GAME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const seen = new Set<string>();
for (const game of gameRegistry) {
  if (!GAME_ID.test(game.id)) {
    throw new Error(`Game id "${game.id}" must be kebab-case`);
  }
  if (seen.has(game.id)) {
    throw new Error(`Duplicate game id "${game.id}"`);
  }
  seen.add(game.id);
}

export function getGame(id: string): GameModule | undefined {
  return gameRegistry.find((game) => game.id === id);
}
