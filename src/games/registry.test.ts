import { describe, expect, it } from "vitest";
import { gameRegistry, getGame } from "./registry";

describe("game registry", () => {
  it("lists Parity and looks games up by id", () => {
    expect(gameRegistry.map((game) => game.id)).toEqual(["parity"]);
    expect(getGame("parity")?.name).toBe("Parity");
    expect(getGame("missing")).toBeUndefined();
    const ids = gameRegistry.map((game) => game.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
