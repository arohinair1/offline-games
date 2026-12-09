import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { isGameMove, listMoves, listSessions } from "../../stats";
import ZetamacGame from "./ZetamacGame";
import { SETTINGS_KEY } from "./logic";

function rejectedDigit(expected: number): string {
  const target = String(expected);
  for (const digit of "0123456789") {
    if (!target.startsWith(digit)) return digit;
  }
  return "0";
}

async function setBound(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  value: string,
) {
  const field = screen.getByRole("textbox", { name });
  await user.clear(field);
  await user.type(field, value);
}

describe("Zetamac sprint", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the default sprint and keeps edits on this device", async () => {
    const user = userEvent.setup();
    const view = render(<ZetamacGame onExit={() => {}} />);

    expect(screen.getByRole("textbox", { name: "Seconds" })).toHaveValue("120");
    expect(screen.getByRole("checkbox", { name: "Addition" })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Duration" })).toHaveValue("120");
    expect(screen.getByRole("textbox", { name: "Addition left minimum" })).toHaveValue("2");
    expect(screen.getByRole("textbox", { name: "Multiplication left maximum" })).toHaveValue("12");

    await user.selectOptions(screen.getByRole("combobox", { name: "Duration" }), "30");
    view.unmount();
    render(<ZetamacGame onExit={() => {}} />);
    expect(screen.getByRole("textbox", { name: "Seconds" })).toHaveValue("30");
    expect(localStorage.getItem(SETTINGS_KEY)).toContain("30");
  });

  it("deals inside the ranges from settings", async () => {
    const user = userEvent.setup();
    render(<ZetamacGame onExit={() => {}} />);
    await user.click(screen.getByRole("checkbox", { name: "Subtraction" }));
    await user.click(screen.getByRole("checkbox", { name: "Multiplication" }));
    await user.click(screen.getByRole("checkbox", { name: "Division" }));
    await setBound(user, "Addition left minimum", "10");
    await setBound(user, "Addition left maximum", "20");
    await setBound(user, "Addition right minimum", "10");
    await setBound(user, "Addition right maximum", "20");
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByTestId("zetamac-time")).toHaveTextContent(/Seconds left: \d+/);
    expect(screen.getByText(/^Score:/)).toBeInTheDocument();

    for (let solved = 0; solved < 4; solved += 1) {
      const problem = screen.getByTestId("zetamac-problem");
      const a = Number(problem.getAttribute("data-a"));
      const b = Number(problem.getAttribute("data-b"));
      const expected = Number(problem.getAttribute("data-expected"));
      expect(problem).toHaveAttribute("data-op", "add");
      expect(a).toBeGreaterThanOrEqual(10);
      expect(a).toBeLessThanOrEqual(20);
      expect(b).toBeGreaterThanOrEqual(10);
      expect(b).toBeLessThanOrEqual(20);
      expect(expected).toBe(a + b);
      await user.type(screen.getByRole("textbox", { name: "Answer" }), String(expected));
      await waitFor(() => {
        expect(screen.getByTestId("zetamac-score")).toHaveTextContent(String(solved + 1));
      });
    }
  });

  it("logs a mistype and advances as soon as the answer is typed", async () => {
    const user = userEvent.setup();
    render(<ZetamacGame onExit={() => {}} />);
    await setBound(user, "Seconds", "45");
    await user.click(screen.getByRole("checkbox", { name: "Subtraction" }));
    await user.click(screen.getByRole("checkbox", { name: "Multiplication" }));
    await user.click(screen.getByRole("checkbox", { name: "Division" }));
    await setBound(user, "Addition left minimum", "10");
    await setBound(user, "Addition left maximum", "20");
    await setBound(user, "Addition right minimum", "10");
    await setBound(user, "Addition right maximum", "20");
    await user.click(screen.getByTestId("zetamac-start"));

    const problem = screen.getByTestId("zetamac-problem");
    const expected = Number(problem.getAttribute("data-expected"));
    const a = Number(problem.getAttribute("data-a"));
    const b = Number(problem.getAttribute("data-b"));
    const input = screen.getByRole("textbox", { name: "Answer" });
    expect(input).toHaveAttribute("inputmode", "numeric");

    const first = String(expected)[0] ?? "";
    await user.type(input, first);
    await user.keyboard("{Enter}");
    expect(input).toHaveValue(first);
    expect(screen.getByTestId("zetamac-score")).toHaveTextContent("0");
    expect(problem).toHaveAttribute("data-expected", String(expected));
    await user.keyboard("{Backspace}");
    expect(input).toHaveValue("");

    const miss = rejectedDigit(expected);
    await user.type(input, miss);
    expect(input).toHaveValue("");
    expect(screen.getByTestId("zetamac-score")).toHaveTextContent("0");

    await user.type(input, String(expected));
    await waitFor(async () => {
      const found = await listMoves({ gameId: "zetamac", order: "asc" });
      expect(found).toHaveLength(2);
    });
    expect(screen.getByTestId("zetamac-score")).toHaveTextContent("1");

    const moves = await listMoves({ gameId: "zetamac", order: "asc" });
    expect(moves.map((move) => move.correct)).toEqual([false, true]);
    const [wrong, right] = moves;
    expect(wrong && isGameMove(wrong, "zetamac")).toBe(true);
    expect(right && isGameMove(right, "zetamac")).toBe(true);
    if (!wrong || !right || !isGameMove(wrong, "zetamac") || !isGameMove(right, "zetamac")) {
      throw new Error("missing zetamac moves");
    }
    expect(wrong.payload).toMatchObject({
      op: "add",
      a,
      b,
      answer: Number(miss),
      expected,
    });
    expect(wrong.durationMs).toBeGreaterThanOrEqual(0);
    expect(right.payload).toMatchObject({
      op: "add",
      a,
      b,
      answer: expected,
      expected,
    });
    expect(right.payload.answer).toBe(right.payload.expected);
    expect(right.payload.mode).toBe("sprint");
    expect(right.payload.settings.seconds).toBe(45);
    expect(right.payload.settings.operations).toEqual(["add"]);
    expect(right.payload.settings.ranges.addition).toEqual({
      left: { min: 10, max: 20 },
      right: { min: 10, max: 20 },
    });
    expect(right.durationMs).toBeGreaterThanOrEqual(wrong.durationMs);

    const [session] = await listSessions({ gameId: "zetamac" });
    expect(session?.meta).toMatchObject({
      mode: "sprint",
      seconds: 45,
      operations: ["add"],
    });
  });

  it("logs a drill on the chosen skill and keeps it off the sprint tag", async () => {
    const user = userEvent.setup();
    render(<ZetamacGame onExit={() => {}} />);
    await user.click(screen.getByRole("radio", { name: "Drill" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Skill" }), "mul-by-12");
    expect(screen.getByRole("radio", { name: "20 problems" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Start drill" }));

    const problem = await screen.findByTestId("zetamac-problem");
    const shown = [problem.getAttribute("data-a"), problem.getAttribute("data-b")];
    expect(shown).toContain("12");
    expect(screen.getByTestId("zetamac-drill-skill")).toHaveTextContent("Multiplying by 12");
    expect(screen.getByTestId("zetamac-time")).toHaveTextContent("0 / 20");

    const expected = problem.getAttribute("data-expected") ?? "";
    await user.type(screen.getByRole("textbox", { name: "Answer" }), expected);
    await waitFor(() => {
      expect(screen.getByTestId("zetamac-time")).toHaveTextContent("1 / 20");
    });

    const moves = await listMoves({ gameId: "zetamac", order: "asc" });
    expect(moves).toHaveLength(1);
    const logged = moves[0];
    expect(logged && isGameMove(logged, "zetamac")).toBe(true);
    if (!logged || !isGameMove(logged, "zetamac")) throw new Error("missing drill move");
    expect(logged.correct).toBe(true);
    expect(logged.payload.mode).toBe("drill");
    expect(logged.payload.category).toBe("mul-by-12");
    expect([String(logged.payload.a), String(logged.payload.b)]).toContain("12");

    const [session] = await listSessions({ gameId: "zetamac" });
    expect(session?.meta).toMatchObject({
      mode: "drill",
      category: "mul-by-12",
      goal: "problems",
      count: 20,
    });
  });
});
