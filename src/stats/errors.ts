export type StatsErrorCode =
  | "not-found"
  | "conflict"
  | "invalid"
  | "unsupported-version";

export class StatsError extends Error {
  readonly code: StatsErrorCode;

  constructor(message: string, code: StatsErrorCode) {
    super(message);
    this.name = "StatsError";
    this.code = code;
  }
}
