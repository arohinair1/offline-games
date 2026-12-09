import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { countMoves, countSessions, listMoves, listSessions } from "./api";
import { nowEpochMs } from "./clock";
import { useGameSession } from "./useGameSession";

function Probe({ autostart = true }: { autostart?: boolean }) {
  const { recordMove } = useGameSession("parity", { rounds: 1 }, { autostart });
  return (
    <button
      type="button"
      onClick={() =>
        void recordMove({
          at: nowEpochMs(),
          durationMs: 12,
          correct: true,
          payload: { n: 8, choice: "even" },
        })
      }
    >
      log
    </button>
  );
}

describe("useGameSession", () => {
  it("records a move and ends the session on unmount", async () => {
    const user = userEvent.setup();
    const view = render(<Probe />);
    await user.click(screen.getByRole("button", { name: "log" }));
    await waitFor(async () => {
      expect(await countMoves()).toBe(1);
    });
    const [move] = await listMoves({ gameId: "parity" });
    expect(move?.payload).toEqual({ n: 8, choice: "even" });
    expect(move?.correct).toBe(true);

    view.unmount();
    await waitFor(async () => {
      const sessions = await listSessions({ gameId: "parity" });
      expect(sessions.length).toBeGreaterThan(0);
      expect(sessions.every((session) => session.endedAt != null)).toBe(true);
    });
  });

  it("keeps a single open session under StrictMode", async () => {
    const user = userEvent.setup();
    render(
      <StrictMode>
        <Probe />
      </StrictMode>,
    );
    await user.click(screen.getByRole("button", { name: "log" }));
    await waitFor(async () => {
      expect(await countMoves()).toBe(1);
    });
    const sessions = await listSessions({ gameId: "parity" });
    const open = sessions.filter((session) => session.endedAt == null);
    expect(open).toHaveLength(1);
    const [move] = await listMoves();
    expect(move?.sessionId).toBe(open[0]?.id);
  });

  it("does not write a session until the first move when autostart is off", async () => {
    const user = userEvent.setup();
    render(<Probe autostart={false} />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(await countSessions()).toBe(0);
    await user.click(screen.getByRole("button", { name: "log" }));
    await waitFor(async () => {
      expect(await countSessions()).toBe(1);
    });
  });
});
