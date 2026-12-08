import { afterEach, describe, expect, it, vi } from "vitest";
import { requestPersistentStorage } from "./persist";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requestPersistentStorage", () => {
  it("reports unsupported when the browser has no persist API", async () => {
    vi.stubGlobal("navigator", {});
    await expect(requestPersistentStorage()).resolves.toEqual({
      supported: false,
      persisted: false,
    });
  });

  it("returns the grant from navigator.storage.persist", async () => {
    vi.stubGlobal("navigator", {
      storage: {
        persisted: vi.fn(async () => false),
        persist: vi.fn(async () => true),
      },
    });
    await expect(requestPersistentStorage()).resolves.toEqual({
      supported: true,
      persisted: true,
    });
  });

  it("stays quiet when persist throws", async () => {
    vi.stubGlobal("navigator", {
      storage: {
        persisted: vi.fn(async () => false),
        persist: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
    });
    await expect(requestPersistentStorage()).resolves.toEqual({
      supported: true,
      persisted: false,
    });
  });
});
