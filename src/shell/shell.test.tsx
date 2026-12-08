import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "../App";
import { listMoves } from "../stats";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("shell", () => {
  it("opens Parity from home, logs a call, and returns", async () => {
    const user = userEvent.setup();
    renderAt("/");

    expect(screen.getByRole("heading", { name: "Aloft" })).toBeInTheDocument();
    expect(await screen.findByText(/Nothing saved on this device yet/)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /Parity/ }));
    const number = await screen.findByTestId("parity-number");
    const n = Number(number.textContent);
    const choice = n % 2 === 0 ? "Even" : "Odd";
    await user.click(screen.getByRole("button", { name: choice }));

    await waitFor(async () => {
      const moves = await listMoves({ gameId: "parity" });
      expect(moves).toHaveLength(1);
      expect(moves[0]?.correct).toBe(true);
      expect(moves[0]?.payload).toMatchObject({ n, choice: choice.toLowerCase() });
      expect(moves[0]?.durationMs).toBeGreaterThanOrEqual(0);
    });

    await user.click(screen.getByRole("button", { name: "Home" }));
    expect(await screen.findByRole("heading", { name: "Aloft" })).toBeInTheDocument();
    expect(await screen.findByText(/1 move saved on this device/)).toBeInTheDocument();
  });

  it("answers from the keyboard and leaves with Escape", async () => {
    const user = userEvent.setup();
    renderAt("/play/parity");
    const number = await screen.findByTestId("parity-number");
    const n = Number(number.textContent);
    await user.keyboard(n % 2 === 0 ? "e" : "o");
    await waitFor(async () => {
      expect(await listMoves({ gameId: "parity" })).toHaveLength(1);
    });
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("heading", { name: "Aloft" })).toBeInTheDocument();
  });

  it("explains an unknown game id", () => {
    renderAt("/play/not-a-game");
    expect(screen.getByRole("heading", { name: "That game isn't here" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back home" })).toHaveAttribute("href", "/");
  });
});
