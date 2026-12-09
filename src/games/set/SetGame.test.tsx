import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "../../App";
import { isGameMove, listMoves, listSessions, nowEpochMs, recordMove, startSession } from "../../stats";
import { buildMovePayload, cardKey, cardKeyCap, findSetIndexes, hasSet, isSet } from "./logic";
import { patternCode, patternOf } from "./patterns";
import type { SetCard } from "./payload";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

function readBoard(): SetCard[] {
  return screen.getAllByTestId("set-card").map((element) => {
    const parts = (element.getAttribute("data-card") ?? "").split(",").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) {
      throw new Error(`Unreadable card ${element.getAttribute("data-card")}`);
    }
    return parts as SetCard;
  });
}

async function clickCard(user: ReturnType<typeof userEvent.setup>, card: SetCard) {
  const button = screen
    .getAllByTestId("set-card")
    .find((element) => element.getAttribute("data-card") === cardKey(card));
  if (!button) throw new Error(`Missing card ${cardKey(card)}`);
  await user.click(button);
}

/** A random deal occasionally has no Set. Say so until one exists. */
async function ensureSet(user: ReturnType<typeof userEvent.setup>) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const board = readBoard();
    if (hasSet(board)) return;
    const before = board.length;
    await user.click(screen.getByRole("button", { name: "No set" }));
    await waitFor(() => {
      expect(screen.getAllByTestId("set-card").length).toBeGreaterThan(before);
    });
  }
  throw new Error("No set appeared");
}

describe("Set", () => {
  it("deals classic from the menu and logs a found set", async () => {
    const user = userEvent.setup();
    renderAt("/play/set");

    await user.click(await screen.findByRole("button", { name: /Classic/ }));
    expect(await screen.findByTestId("set-board")).toHaveAttribute("data-cols", "4");
    expect(screen.getAllByTestId("set-card")).toHaveLength(12);
    expect(screen.getByTestId("set-board")).toHaveAttribute("data-marks", "true");

    await ensureSet(user);
    const board = readBoard();
    const indexes = findSetIndexes(board)[0];
    expect(indexes).toBeDefined();
    for (const index of indexes!) await clickCard(user, board[index]!);

    await waitFor(async () => {
      const moves = await listMoves({ gameId: "set" });
      const claim = moves.find(
        (move) => isGameMove(move, "set") && move.payload.kind === "claim" && move.correct === true,
      );
      expect(claim).toBeDefined();
      if (!claim || !isGameMove(claim, "set")) return;
      expect(claim.durationMs).toBeGreaterThanOrEqual(0);
      expect(claim.payload.mode).toBe("classic");
      expect(claim.payload.boardSize).toBe(board.length);
      expect(claim.payload.board).toHaveLength(board.length);
      expect(claim.payload.claim).toEqual(indexes!.map((index) => board[index]));
      expect(claim.payload.hintsUsed).toBe(0);
      const relations = claim.payload.relations;
      expect(relations).not.toBeNull();
      for (const relation of Object.values(relations ?? {})) {
        expect(relation === "same" || relation === "different").toBe(true);
      }
      const grew = moves.some(
        (move) => isGameMove(move, "set") && move.payload.kind === "no-set" && move.correct === true,
      );
      expect(claim.payload.timedFrom).toBe(grew ? "added" : "deal");
      expect(claim.payload.msSinceLastSet).toBeGreaterThanOrEqual(0);
    });

    await waitFor(async () => {
      const sessions = await listSessions({ gameId: "set" });
      expect(sessions.some((session) => session.meta && typeof session.meta === "object")).toBe(
        true,
      );
      expect(sessions[0]?.meta).toMatchObject({ mode: "classic", deckSize: 81, dealSize: 12 });
    });
  });

  it("logs a wrong triple without changing the board", async () => {
    const user = userEvent.setup();
    renderAt("/play/set");
    await user.click(await screen.findByRole("button", { name: /Classic/ }));
    await screen.findByTestId("set-board");
    const board = readBoard();
    const miss = firstMiss(board);
    expect(miss).not.toBeNull();
    for (const card of miss!) await clickCard(user, card);

    await waitFor(async () => {
      const moves = await listMoves({ gameId: "set" });
      const wrong = moves.find((move) => isGameMove(move, "set") && move.correct === false);
      expect(wrong && isGameMove(wrong, "set") ? wrong.payload.kind : null).toBe("claim");
      if (!wrong || !isGameMove(wrong, "set") || wrong.payload.relations == null) return;
      expect(Object.values(wrong.payload.relations)).toContain("mixed");
    });
    expect(readBoard().map(cardKey)).toEqual(board.map(cardKey));
  });

  it("selects from the keyboard and records a hinted set", async () => {
    const user = userEvent.setup();
    renderAt("/play/set");
    await user.keyboard("c");
    await screen.findByTestId("set-board");
    await ensureSet(user);
    await user.click(screen.getByRole("button", { name: "Hint" }));
    expect(screen.getAllByTestId("set-card").some((card) => card.getAttribute("data-hint") === "true")).toBe(
      true,
    );

    const board = readBoard();
    const indexes = findSetIndexes(board)[0]!;
    for (const index of indexes) {
      const key = cardKeyCap(index, 4);
      expect(key).not.toBeNull();
      await user.keyboard(key!);
    }

    await waitFor(async () => {
      const moves = await listMoves({ gameId: "set" });
      const claim = moves.find(
        (move) => isGameMove(move, "set") && move.payload.kind === "claim" && move.correct,
      );
      expect(claim && isGameMove(claim, "set") ? claim.payload.hintsUsed : null).toBe(1);
    });
  });

  it("starts junior with nine cards and toggles color marks", async () => {
    const user = userEvent.setup();
    renderAt("/play/set");
    expect(await screen.findByRole("checkbox", { name: "Color marks" })).toBeChecked();
    await user.keyboard("j");
    expect(await screen.findAllByTestId("set-card")).toHaveLength(9);
    const board = screen.getByTestId("set-board");
    expect(board).toHaveAttribute("data-cols", "3");
    expect(board).toHaveAttribute("data-marks", "true");
    await user.keyboard("m");
    expect(board).toHaveAttribute("data-marks", "false");
    await waitFor(async () => {
      const sessions = await listSessions({ gameId: "set" });
      expect(sessions[0]?.meta).toMatchObject({ mode: "junior", deckSize: 27, dealSize: 9 });
    });
  });

  it("deals a practice board of one type and logs the find as practice", async () => {
    const user = userEvent.setup();
    renderAt("/play/set?practice=SDDS");

    expect(
      await screen.findByText("Different shapes, different colors, same number, same shading"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("set-board")).toHaveAttribute("data-cols", "3");
    const cards = readBoard();
    expect(cards).toHaveLength(9);
    const sets = findSetIndexes(cards);
    expect(sets.length).toBeGreaterThan(0);
    for (const indexes of sets) {
      const claim = indexes.map((index) => cards[index]!) as [SetCard, SetCard, SetCard];
      expect(patternCode(patternOf(claim)!)).toBe("SDDS");
    }

    for (const index of sets[0]!) await clickCard(user, cards[index]!);
    await waitFor(async () => {
      const moves = await listMoves({ gameId: "set" });
      const claim = moves.find((move) => isGameMove(move, "set") && move.correct === true);
      expect(claim && isGameMove(claim, "set") ? claim.payload.play : null).toBe("practice");
      if (!claim || !isGameMove(claim, "set")) return;
      expect(claim.payload.drill).toBe("SDDS");
      expect(claim.payload.mode).toBe("classic");
    });
    const sessions = await listSessions({ gameId: "set" });
    expect(sessions.some((session) => session.meta && typeof session.meta === "object")).toBe(true);
    expect(sessions[0]?.meta).toMatchObject({ play: "practice", drill: "SDDS" });
  });

  it("drills the slowest type that has enough classic finds", async () => {
    const sitting = await startSession({
      gameId: "set",
      meta: { mode: "classic", deckSize: 81, dealSize: 12, play: "classic" },
    });
    for (const [code, durationMs] of [
      ["DDDD", 2000],
      ["DDDD", 2200],
      ["DDDD", 1800],
      ["DSSS", 9000],
      ["DSSS", 8800],
      ["DSSS", 9400],
    ] as const) {
      const cards: [SetCard, SetCard, SetCard] =
        code === "DDDD"
          ? [
              [0, 0, 0, 0],
              [1, 1, 1, 1],
              [2, 2, 2, 2],
            ]
          : [
              [0, 1, 2, 0],
              [1, 1, 2, 0],
              [2, 1, 2, 0],
            ];
      await recordMove({
        sessionId: sitting.id,
        gameId: "set",
        at: nowEpochMs(),
        durationMs,
        correct: true,
        payload: buildMovePayload({
          mode: "classic",
          board: cards,
          claim: cards,
          hintsUsed: 0,
          timedFrom: "deal",
          msSinceLastSet: durationMs,
          play: "classic",
        }),
      });
    }

    renderAt("/play/set?practice=weakest");
    expect(
      await screen.findByText("Different numbers, same shape, same color, same shading"),
    ).toBeInTheDocument();
    const cards = readBoard();
    for (const indexes of findSetIndexes(cards)) {
      const claim = indexes.map((index) => cards[index]!) as [SetCard, SetCard, SetCard];
      expect(patternCode(patternOf(claim)!)).toBe("DSSS");
    }
  });
});

function firstMiss(board: readonly SetCard[]): [SetCard, SetCard, SetCard] | null {
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        const claim = [board[i]!, board[j]!, board[k]!] as [SetCard, SetCard, SetCard];
        if (!isSet(claim)) return claim;
      }
    }
  }
  return null;
}
