import type { ParityChoice } from "./payload";

export const PARITY_ROUNDS = 8;

/** Integer in 0–99. `random` must return a number in [0, 1]. */
export function nextNumber(random: () => number = Math.random): number {
  const value = Math.floor(random() * 100);
  if (!Number.isFinite(value)) return 0;
  return Math.min(99, Math.max(0, value));
}

export function isCorrect(n: number, choice: ParityChoice): boolean {
  return (n % 2 === 0) === (choice === "even");
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}
