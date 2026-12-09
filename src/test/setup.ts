import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { deleteStatsDb } from "../stats/db";

beforeEach(async () => {
  await deleteStatsDb();
});

afterEach(async () => {
  cleanup();
  await deleteStatsDb();
});
