import { describe, expect, it } from "vitest";
import { gameRegistry, getGame } from "./registry";

describe("game registry", () => {
  it("lists Parity and looks games up by id", () => {
    expect(gameRegistry.map((game) => game.id)).toEqual(["parity", "zetamac", "set"]);
    expect(getGame("parity")?.name).toBe("Parity");
    expect(getGame("zetamac")?.name).toBe("Zetamac");
    expect(getGame("set")?.name).toBe("Set");
    expect(getGame("missing")).toBeUndefined();
    const ids = gameRegistry.map((game) => game.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
