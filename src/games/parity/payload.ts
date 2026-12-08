export const parityGameId = "parity" as const;

export type ParityChoice = "even" | "odd";

/** One Parity call. Other games declare their own payload the same way. */
export interface ParityMovePayload {
  /** Number shown to the player, 0–99. */
  n: number;
  choice: ParityChoice;
}

declare module "#aloft/stats-payloads" {
  interface GameMovePayloads {
    parity: ParityMovePayload;
  }
}
