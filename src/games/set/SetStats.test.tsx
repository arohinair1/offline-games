import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { Move } from "../../stats";
import { generatedExample, patternFromCode } from "./patterns";
import type { SetMovePayload, SetRelations } from "./payload";
import SetStats from "./SetStats";

function move(id: string, durationMs: number, code: string, at: number): Move<SetMovePayload> {
  const pattern = patternFromCode(code)!;
  const claim = generatedExample(pattern)!;
  return {
    id,
    sessionId: "s",
    gameId: "set",
    at,
    durationMs,
    correct: true,
    payload: {
      mode: "classic",
      kind: "claim",
      board: [...claim],
      boardSize: 9,
      claim,
      relations: pattern as SetRelations,
      hintsUsed: 0,
      timedFrom: "deal",
      msSinceLastSet: durationMs,
      play: "classic",
    },
  };
}

describe("Set type stats", () => {
  it("shows an example set and a practice link for each type", () => {
    const moves = [1, 2, 3].map((index) => move(`d${index}`, 3000 + index, "DDDD", index));
    render(
      <MemoryRouter>
        <SetStats sessions={[]} moves={moves} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Practice my weakest" })).toHaveAttribute(
      "href",
      "/play/set?practice=weakest",
    );
    expect(screen.getByText(/Slowest so far: All four different/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Practice All four different" })).toHaveAttribute(
      "href",
      "/play/set?practice=DDDD",
    );
    expect(screen.getByRole("link", { name: "Practice Different shapes, different colors, same number, same shading" })).toHaveAttribute(
      "href",
      "/play/set?practice=SDDS",
    );

    const history = screen.getByText("From your games");
    const article = history.closest("article");
    expect(article).toHaveAttribute("data-type", "DDDD");
    expect(article).toHaveTextContent("3 sets · 3.0 s average");
    const examples = article?.querySelectorAll("[data-testid='type-example']");
    expect(examples).toHaveLength(3);

    expect(screen.getAllByText("Example").length).toBeGreaterThan(0);
    expect(document.querySelectorAll("[data-type]")).toHaveLength(15);
    expect(screen.queryByText("All four the same")).not.toBeInTheDocument();
    expect(screen.queryByText(/Not a real set/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Practice All four the same" })).not.toBeInTheDocument();
  });
});