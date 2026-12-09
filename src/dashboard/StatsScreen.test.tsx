import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { importStats, type Move, type Session } from "../stats";
import { StatsScreen } from "./StatsScreen";

afterEach(() => {
  vi.restoreAllMocks();
});

const dec1 = Date.UTC(2026, 11, 1, 15);
const dec3 = Date.UTC(2026, 11, 3, 15);

function session(
  id: string,
  gameId: string,
  startedAt: number,
  meta: Session["meta"] = null,
): Session {
  return {
    id,
    gameId,
    startedAt,
    endedAt: startedAt + 60_000,
    durationMs: 60_000,
    meta,
  };
}

function move(
  id: string,
  sessionId: string,
  gameId: string,
  at: number,
  durationMs: number,
  correct: boolean | null,
  payload: unknown,
): Move {
  return { id, sessionId, gameId, at, durationMs, correct, payload };
}

function archive(sessions: Session[], moves: Move[]) {
  return {
    format: "aloft-stats" as const,
    formatVersion: 1 as const,
    exportedAt: 1,
    schemaVersion: 1,
    sessions,
    moves,
  };
}

function sample() {
  return archive(
    [
      session("p1", "parity", dec1, { rounds: 8 }),
      session("p2", "parity", dec3, { rounds: 8 }),
      session("set1", "set", dec1),
      session("math1", "zetamac", dec3, { seconds: 120, operations: ["add", "mul"] }),
    ],
    [
      move("pe", "p1", "parity", dec1 + 1, 200, true, { n: 2, choice: "even" }),
      move("po", "p1", "parity", dec1 + 2, 400, false, { n: 3, choice: "even" }),
      move("pe2", "p2", "parity", dec3 + 1, 150, true, { n: 4, choice: "even" }),
      move("easy", "set1", "set", dec1 + 3, 800, true, {
        mode: "classic",
        kind: "claim",
        boardSize: 12,
        board: [
          [0, 0, 0, 0],
          [1, 1, 1, 1],
          [2, 2, 2, 2],
        ],
        claim: [
          [0, 0, 0, 0],
          [1, 1, 1, 1],
          [2, 2, 2, 2],
        ],
        relations: {
          number: "different",
          shape: "different",
          color: "different",
          shading: "different",
        },
        hintsUsed: 0,
        timedFrom: "deal",
        msSinceLastSet: 800,
      }),
      move("easy-2", "set1", "set", dec1 + 6, 700, true, {
        mode: "classic",
        kind: "claim",
        boardSize: 12,
        board: [
          [0, 0, 0, 0],
          [1, 1, 1, 1],
          [2, 2, 2, 2],
        ],
        claim: [
          [0, 0, 0, 0],
          [1, 1, 1, 1],
          [2, 2, 2, 2],
        ],
        relations: {
          number: "different",
          shape: "different",
          color: "different",
          shading: "different",
        },
        hintsUsed: 0,
        timedFrom: "deal",
        msSinceLastSet: 700,
      }),
      move("easy-3", "set1", "set", dec1 + 7, 900, true, {
        mode: "classic",
        kind: "claim",
        boardSize: 12,
        board: [
          [0, 0, 0, 0],
          [1, 1, 1, 1],
          [2, 2, 2, 2],
        ],
        claim: [
          [0, 0, 0, 0],
          [1, 1, 1, 1],
          [2, 2, 2, 2],
        ],
        relations: {
          number: "different",
          shape: "different",
          color: "different",
          shading: "different",
        },
        hintsUsed: 0,
        timedFrom: "deal",
        msSinceLastSet: 900,
      }),
      move("hard", "set1", "set", dec1 + 4, 2400, true, {
        mode: "classic",
        kind: "claim",
        boardSize: 12,
        board: [
          [0, 0, 0, 0],
          [0, 1, 1, 1],
          [0, 2, 2, 2],
        ],
        claim: [
          [0, 0, 0, 0],
          [0, 1, 1, 1],
          [0, 2, 2, 2],
        ],
        relations: {
          number: "same",
          shape: "different",
          color: "different",
          shading: "different",
        },
        hintsUsed: 0,
        timedFrom: "set",
        msSinceLastSet: 2400,
      }),
      move("hard-2", "set1", "set", dec1 + 8, 2300, true, {
        mode: "classic",
        kind: "claim",
        boardSize: 12,
        board: [
          [0, 0, 0, 0],
          [0, 1, 1, 1],
          [0, 2, 2, 2],
        ],
        claim: [
          [0, 0, 0, 0],
          [0, 1, 1, 1],
          [0, 2, 2, 2],
        ],
        relations: {
          number: "same",
          shape: "different",
          color: "different",
          shading: "different",
        },
        hintsUsed: 0,
        timedFrom: "set",
        msSinceLastSet: 2300,
      }),
      move("hard-3", "set1", "set", dec1 + 9, 2500, true, {
        mode: "classic",
        kind: "claim",
        boardSize: 12,
        board: [
          [0, 0, 0, 0],
          [0, 1, 1, 1],
          [0, 2, 2, 2],
        ],
        claim: [
          [0, 0, 0, 0],
          [0, 1, 1, 1],
          [0, 2, 2, 2],
        ],
        relations: {
          number: "same",
          shape: "different",
          color: "different",
          shading: "different",
        },
        hintsUsed: 0,
        timedFrom: "set",
        msSinceLastSet: 2500,
      }),
      move("miss", "set1", "set", dec1 + 5, 100, false, {
        mode: "classic",
        kind: "claim",
        boardSize: 12,
        board: [],
        claim: [
          [0, 0, 0, 0],
          [0, 1, 0, 0],
          [1, 1, 0, 0],
        ],
        relations: {
          number: "mixed",
          shape: "mixed",
          color: "same",
          shading: "same",
        },
        hintsUsed: 0,
        timedFrom: "set",
        msSinceLastSet: 100,
      }),
      move("add", "math1", "zetamac", dec3 + 2, 400, true, {
        op: "add",
        a: 3,
        b: 4,
        answer: 7,
        expected: 7,
      }),
      move("mul", "math1", "zetamac", dec3 + 3, 2500, true, {
        op: "mul",
        a: 9,
        b: 8,
        answer: 72,
        expected: 72,
      }),
      move("typo", "math1", "zetamac", dec3 + 4, 40, false, {
        op: "mul",
        a: 9,
        b: 8,
        answer: 71,
        expected: 72,
      }),
    ],
  );
}

function renderStats() {
  return render(
    <MemoryRouter>
      <StatsScreen />
    </MemoryRouter>,
  );
}

describe("stats dashboard", () => {
  it("shows the cross-game log and each analyzer when the device has play", async () => {
    await importStats(sample());
    renderStats();

    expect(await screen.findByRole("heading", { name: "Totals" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Totals" })).toHaveTextContent("4");
    expect(screen.getByRole("img", { name: /Sessions over time/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Recent" })).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Parity" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Calls" })).toBeInTheDocument();
    expect(screen.getByText("Even")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Parity accuracy/ })).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Set" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Set types" })).toBeInTheDocument();
    expect(screen.getByText("Easiest")).toBeInTheDocument();
    expect(screen.getByText("Hardest")).toBeInTheDocument();
    expect(screen.getAllByText(/All four different/).length).toBeGreaterThan(0);

    expect(screen.getByRole("heading", { name: "Zetamac" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByText(/fewer than 8 times/)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Pick a skill to drill" })).toBeInTheDocument();
  });

  it("renders no game analysis when the log is empty, and none for games with no moves", async () => {
    const empty = renderStats();
    expect(await screen.findByText(/Nothing saved on this device yet/)).toBeInTheDocument();
    expect(screen.queryByText("Easiest")).not.toBeInTheDocument();
    expect(screen.queryByText("Fastest fact")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Calls" })).not.toBeInTheDocument();
    empty.unmount();

    await importStats(
      archive(
        [session("p", "parity", dec1)],
        [move("only", "p", "parity", dec1, 180, true, { n: 8, choice: "even" })],
      ),
    );
    render(
      <MemoryRouter>
        <StatsScreen />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Calls" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Set types" })).not.toBeInTheDocument();
    expect(screen.queryByText("Fastest fact")).not.toBeInTheDocument();
  });

  it("downloads a backup and imports one", async () => {
    const user = userEvent.setup();
    await importStats(sample());
    renderStats();
    await screen.findByRole("heading", { name: "Totals" });

    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:aloft-stats");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) {
      clicked.push(this);
    });
    await user.click(screen.getByRole("button", { name: "Export backup" }));
    expect(await screen.findByText("Backup downloaded.")).toBeInTheDocument();
    expect(clicked[0]?.download).toMatch(/^aloft-stats-\d{4}-\d{2}-\d{2}\.json$/);

    const incoming = archive(
      [session("extra", "zetamac", dec1, { seconds: 30, operations: ["add"] })],
      [move("plus", "extra", "zetamac", dec1, 250, true, { op: "add", a: 6, b: 6, answer: 12, expected: 12 })],
    );
    const file = new File([JSON.stringify(incoming)], "aloft-stats.json", { type: "application/json" });
    await user.upload(screen.getByLabelText("Backup file"), file);
    expect(await screen.findByText(/aloft-stats.json: 1 session, 1 move/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Merge into this device" }));
    expect(await screen.findByText("Merged 1 session and 1 move.")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("region", { name: "Totals" })).toHaveTextContent("5");
    });
    expect(screen.getByRole("heading", { name: "Parity" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
  });

  it("replaces the device log only after a second confirmation", async () => {
    const user = userEvent.setup();
    await importStats(
      archive(
        [session("p", "parity", dec1)],
        [move("only", "p", "parity", dec1, 180, true, { n: 8, choice: "even" })],
      ),
    );
    renderStats();
    expect(await screen.findByRole("heading", { name: "Parity" })).toBeInTheDocument();

    const incoming = archive(
      [session("math", "zetamac", dec1)],
      [move("mul", "math", "zetamac", dec1, 900, true, { op: "mul", a: 3, b: 5, answer: 15, expected: 15 })],
    );
    await user.upload(
      screen.getByLabelText("Backup file"),
      new File([JSON.stringify(incoming)], "replace.json", { type: "application/json" }),
    );
    await user.click(await screen.findByRole("button", { name: "Replace everything on this device" }));
    expect(screen.getByRole("heading", { name: "Parity" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yes, replace saved games" }));
    expect(await screen.findByText("Replaced this device with 1 session and 1 move.")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Parity" })).not.toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByText(/fewer than 8 times/)).toBeInTheDocument();
  });

  it("rejects a file that is not a backup", async () => {
    const user = userEvent.setup();
    renderStats();
    await screen.findByRole("button", { name: "Import backup" });
    await user.upload(
      screen.getByLabelText("Backup file"),
      new File(["{"], "bad.json", { type: "application/json" }),
    );
    expect(await screen.findByText("That file isn't JSON.")).toBeInTheDocument();

    await user.upload(
      screen.getByLabelText("Backup file"),
      new File([JSON.stringify({ hello: true })], "nope.json", { type: "application/json" }),
    );
    expect(await screen.findByText("That file isn't an Aloft backup.")).toBeInTheDocument();
  });

  it("is linked from home and mounted at /stats", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Stats" })).toHaveAttribute("href", "/stats");

    render(
      <MemoryRouter initialEntries={["/stats"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Stats" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });
});
