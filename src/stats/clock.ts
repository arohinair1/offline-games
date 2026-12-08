/**
 * Epoch milliseconds, with a fractional part when the platform clock allows it.
 * `performance.timeOrigin + performance.now()` stays monotonic within a page
 * and is comparable across sessions as wall-clock time.
 */
export function nowEpochMs(): number {
  if (
    typeof performance !== "undefined" &&
    typeof performance.timeOrigin === "number" &&
    typeof performance.now === "function"
  ) {
    return performance.timeOrigin + performance.now();
  }
  return Date.now();
}
