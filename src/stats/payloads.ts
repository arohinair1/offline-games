/**
 * Per-game move payloads.
 *
 * Games augment `GameMovePayloads` from their own folder. Do not add payload
 * fields in this file — it would become a merge hotspot for parallel work.
 *
 * @example
 * declare module "#aloft/stats-payloads" {
 *   interface GameMovePayloads {
 *     set: SetMovePayload;
 *   }
 * }
 */
// Games add members by module augmentation. This declaration is the merge target.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface GameMovePayloads {}
