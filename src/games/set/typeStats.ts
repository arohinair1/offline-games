import type { Move, Session } from "../../stats/types";
import {
  MIN_TYPE_SAMPLES,
  allPatterns,
  describePattern,
  differenceCount,
  generatedExample,
  identicalExample,
  isPlayablePattern,
  patternCode,
  patternFromRelations,
  patternOf,
  traitCountPhrase,
  type SetPattern,
} from "./patterns";
import { SET_ATTRIBUTES, type SetCard, type SetRelations } from "./payload";

export interface TypeSummary {
  code: string;
  pattern: SetPattern;
  label: string;
  differenceCount: number;
  playable: boolean;
  classicCount: number;
  classicMean: number | null;
  practiceCount: number;
  practiceMean: number | null;
  /** Hint presses on classic and junior finds of this type. */
  hints: number;
  /** Enough classic or junior finds to rank against other types. */
  ranked: boolean;
  example: [SetCard, SetCard, SetCard] | null;
  exampleSource: "history" | "generated" | "none";
}

export interface TypeCatalog {
  types: TypeSummary[];
  /** Fastest classic type first, among types that clear the sample threshold. */
  ranked: TypeSummary[];
  easiest: TypeSummary | null;
  hardest: TypeSummary | null;
  /** Slowest ranked type, or null when nothing has enough finds. */
  weakest: TypeSummary | null;
  insight: string;
  classicFinds: number;
  practiceFinds: number;
}

interface Find {
  code: string;
  practice: boolean;
  durationMs: number;
  at: number;
  claim: [SetCard, SetCard, SetCard] | null;
  hints: number;
}

export function buildTypeCatalog(input: {
  sessions: readonly Session[];
  moves: readonly Move[];
}): TypeCatalog {
  const practiceSessions = new Set(
    input.sessions.filter((session) => isPracticeMeta(session.meta)).map((session) => session.id),
  );
  const finds = input.moves.flatMap((move) => {
    const found = readFind(move, practiceSessions);
    return found ? [found] : [];
  });

  const types = allPatterns().map((pattern) => summarize(pattern, finds));
  const ranked = types
    .filter((type) => type.ranked && type.classicMean != null)
    .sort(
      (a, b) =>
        (a.classicMean ?? 0) - (b.classicMean ?? 0) ||
        b.classicCount - a.classicCount ||
        a.label.localeCompare(b.label),
    );
  const easiest = ranked[0] ?? null;
  const hardest = ranked.length > 0 ? (ranked[ranked.length - 1] ?? null) : null;
  const insight = `${difficultyInsight(ranked)} ${practiceSentence(types)}`.trim();
  return {
    types,
    ranked,
    easiest,
    hardest,
    weakest: hardest,
    insight,
    classicFinds: finds.filter((find) => !find.practice).length,
    practiceFinds: finds.filter((find) => find.practice).length,
  };
}

export function weakestPattern(input: {
  sessions: readonly Session[];
  moves: readonly Move[];
}): SetPattern | null {
  return buildTypeCatalog(input).weakest?.pattern ?? null;
}

export function formatFindTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms / 1000)} s`;
}

export function describePracticeRound(input: {
  roundMeanMs: number;
  classicMeanMs: number | null;
  classicCount: number;
  priorPracticeMeanMs: number | null;
  priorPracticeCount: number;
}): string {
  const parts = [`This round averaged ${formatFindTime(input.roundMeanMs)}.`];
  if (input.classicMeanMs != null && input.classicCount > 0) {
    const classic = formatFindTime(input.classicMeanMs);
    const noun = input.classicCount === 1 ? "set" : "sets";
    const delta = input.classicMeanMs - input.roundMeanMs;
    const gap = formatFindTime(Math.abs(delta));
    if (Math.abs(delta) < 500) {
      parts.push(
        `Classic and junior games are about the same, ${classic} over ${input.classicCount} ${noun}.`,
      );
    } else if (delta > 0) {
      parts.push(
        `That's ${gap} faster than classic and junior games (${classic} over ${input.classicCount} ${noun}).`,
      );
    } else {
      parts.push(
        `That's ${gap} slower than classic and junior games (${classic} over ${input.classicCount} ${noun}).`,
      );
    }
  } else {
    parts.push("No classic or junior sets of this type yet.");
  }
  if (input.priorPracticeMeanMs != null && input.priorPracticeCount > 0) {
    const noun = input.priorPracticeCount === 1 ? "set" : "sets";
    parts.push(
      `Earlier practice averaged ${formatFindTime(input.priorPracticeMeanMs)} over ${input.priorPracticeCount} ${noun}.`,
    );
  }
  return parts.join(" ");
}

function summarize(pattern: SetPattern, finds: readonly Find[]): TypeSummary {
  const code = patternCode(pattern);
  const mine = finds.filter((find) => find.code === code);
  const classic = mine.filter((find) => !find.practice);
  const practice = mine.filter((find) => find.practice);
  const playable = isPlayablePattern(pattern);
  const history = mostRecentClaim(mine);
  const generated = playable ? generatedExample(pattern) : identicalExample();
  return {
    code,
    pattern,
    label: describePattern(pattern),
    differenceCount: differenceCount(pattern),
    playable,
    classicCount: classic.length,
    classicMean: mean(classic.map((find) => find.durationMs)),
    practiceCount: practice.length,
    practiceMean: mean(practice.map((find) => find.durationMs)),
    hints: classic.reduce((sum, find) => sum + find.hints, 0),
    ranked: playable && classic.length >= MIN_TYPE_SAMPLES,
    example: history ?? generated,
    exampleSource: history ? "history" : generated ? "generated" : "none",
  };
}

function mostRecentClaim(finds: readonly Find[]): [SetCard, SetCard, SetCard] | null {
  let best: Find | null = null;
  for (const find of finds) {
    if (!find.claim) continue;
    if (best == null || find.at > best.at) best = find;
  }
  return best?.claim ?? null;
}

const CLEAR_GAP_MS = 1000;

function difficultyInsight(ranked: readonly TypeSummary[]): string {
  if (ranked.length === 0) {
    return "A type needs at least 3 finds in a classic or junior game before it is ranked. Practice is kept separate.";
  }
  if (ranked.length === 1) {
    return `${ranked[0]!.label} is the only type with at least 3 finds, so there isn't a comparison yet.`;
  }

  const groups = new Map<number, TypeSummary[]>();
  for (const type of ranked) {
    const list = groups.get(type.differenceCount) ?? [];
    list.push(type);
    groups.set(type.differenceCount, list);
  }

  const groupList = [...groups.entries()].map(([k, types]) => {
    const count = types.reduce((sum, type) => sum + type.classicCount, 0);
    const totalMs = types.reduce((sum, type) => sum + (type.classicMean ?? 0) * type.classicCount, 0);
    return { k, mean: count === 0 ? 0 : totalMs / count, types };
  });

  let within: { spread: number; k: number; fast: TypeSummary; slow: TypeSummary } | null = null;
  for (const group of groupList) {
    if (group.types.length < 2) continue;
    const ordered = [...group.types].sort((a, b) => (a.classicMean ?? 0) - (b.classicMean ?? 0));
    const fast = ordered[0]!;
    const slow = ordered[ordered.length - 1]!;
    const spread = (slow.classicMean ?? 0) - (fast.classicMean ?? 0);
    if (within == null || spread > within.spread) within = { spread, k: group.k, fast, slow };
  }

  const orderedGroups = [...groupList].sort((a, b) => a.mean - b.mean);
  const fastGroup = orderedGroups[0];
  const slowGroup = orderedGroups[orderedGroups.length - 1];
  if (fastGroup == null || slowGroup == null) {
    return "The ranked types are too close to say whether the hard part is how many traits differ or which ones.";
  }
  const between = groupList.length >= 2 ? slowGroup.mean - fastGroup.mean : null;
  const withinSpread = within?.spread ?? null;
  const countClear = between != null && between >= CLEAR_GAP_MS;
  const whichClear = withinSpread != null && withinSpread >= CLEAR_GAP_MS;
  const countLeads =
    countClear && (withinSpread == null || (between ?? 0) >= withinSpread * 1.25);
  const whichLeads =
    whichClear && withinSpread != null && (between == null || withinSpread >= (between ?? 0) * 1.25);

  if (countClear && whichClear && !countLeads && !whichLeads && within) {
    return `Both how many traits differ and which ones show up. ${paceComparison(slowGroup, fastGroup)} ${whichDetail(within)}`;
  }
  if (countLeads) return countSentence(fastGroup, slowGroup, within != null);
  if (whichLeads && within) return whichSentence(within);
  return "The ranked types are too close to say whether the hard part is how many traits differ or which ones.";
}

function countSentence(
  fast: { k: number; mean: number },
  slow: { k: number; mean: number },
  withinMeasured: boolean,
): string {
  const comparison = paceComparison(slow, fast);
  if (!withinMeasured) {
    return `Times line up with how many traits differ. ${comparison} Not enough types of the same size yet to tell whether a particular trait is the hard part.`;
  }
  return `It's how many traits differ, more than which ones. ${comparison} Types with the same number of differences are close together.`;
}

function paceComparison(slow: { k: number; mean: number }, fast: { k: number; mean: number }): string {
  return `${capitalize(traitCountPhrase(slow.k))} averages ${formatFindTime(slow.mean)}, and ${traitCountPhrase(fast.k)} averages ${formatFindTime(fast.mean)}.`;
}

function whichSentence(within: { k: number; fast: TypeSummary; slow: TypeSummary }): string {
  return `Which traits differ matters more than how many. ${whichDetail(within)}`;
}

function whichDetail(within: { k: number; fast: TypeSummary; slow: TypeSummary }): string {
  return `Among sets with ${traitCountPhrase(within.k)}, "${within.fast.label}" averages ${formatFindTime(within.fast.classicMean ?? 0)} and "${within.slow.label}" averages ${formatFindTime(within.slow.classicMean ?? 0)}.`;
}

function practiceSentence(types: readonly TypeSummary[]): string {
  const both = types.filter(
    (type) =>
      type.playable &&
      type.classicCount >= MIN_TYPE_SAMPLES &&
      type.practiceCount >= MIN_TYPE_SAMPLES &&
      type.classicMean != null &&
      type.practiceMean != null,
  );
  if (both.length === 0) return "";
  const clearest = [...both].sort(
    (a, b) =>
      Math.abs((b.classicMean ?? 0) - (b.practiceMean ?? 0)) -
      Math.abs((a.classicMean ?? 0) - (a.practiceMean ?? 0)),
  )[0]!;
  const gap = (clearest.classicMean ?? 0) - (clearest.practiceMean ?? 0);
  const classic = formatFindTime(clearest.classicMean ?? 0);
  const practice = formatFindTime(clearest.practiceMean ?? 0);
  const sets = `${clearest.practiceCount} ${clearest.practiceCount === 1 ? "set" : "sets"}`;
  if (Math.abs(gap) < 500) {
    return `Practice and classic are close on "${clearest.label}": ${practice} in practice, ${classic} in classic and junior games.`;
  }
  if (gap > 0) {
    return `Practice on "${clearest.label}" is faster than classic and junior games: ${practice} average over ${sets}, against ${classic}.`;
  }
  return `Practice on "${clearest.label}" is still slower than classic and junior games: ${practice} average over ${sets}, against ${classic}.`;
}

function readFind(move: Move, practiceSessions: ReadonlySet<string>): Find | null {
  if (move.gameId !== "set" || move.correct !== true) return null;
  if (!Number.isFinite(move.durationMs) || move.durationMs < 0) return null;
  if (!isRecord(move.payload) || move.payload.kind !== "claim") return null;
  const classified = classifyPayload(move.payload);
  if (!classified) return null;
  const practice = move.payload.play === "practice" || practiceSessions.has(move.sessionId);
  return {
    code: classified.code,
    practice,
    durationMs: move.durationMs,
    at: Number.isFinite(move.at) ? move.at : 0,
    claim: classified.claim,
    hints: readHints(move.payload.hintsUsed),
  };
}

function classifyPayload(payload: Record<string, unknown>): {
  code: string;
  claim: [SetCard, SetCard, SetCard] | null;
} | null {
  const claim = readClaim(payload.claim);
  if (claim) {
    const fromCards = patternOf(claim);
    if (fromCards) return { code: patternCode(fromCards), claim };
  }
  const relations = readRelations(payload.relations);
  if (!relations) return null;
  const fromRelations = patternFromRelations(relations);
  if (!fromRelations) return null;
  return { code: patternCode(fromRelations), claim: null };
}

function readClaim(value: unknown): [SetCard, SetCard, SetCard] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const cards = value.map(readCard);
  if (cards.some((card) => card == null)) return null;
  return cards as [SetCard, SetCard, SetCard];
}

function readCard(value: unknown): SetCard | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  if (value.some((part) => part !== 0 && part !== 1 && part !== 2)) return null;
  return [value[0], value[1], value[2], value[3]];
}

function readRelations(value: unknown): SetRelations | null {
  if (!isRecord(value)) return null;
  const relations = {} as SetRelations;
  for (const attribute of SET_ATTRIBUTES) {
    const relation = value[attribute];
    if (relation !== "same" && relation !== "different" && relation !== "mixed") return null;
    relations[attribute] = relation;
  }
  return relations;
}

function readHints(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

function isPracticeMeta(meta: Session["meta"]): boolean {
  return isRecord(meta) && meta.play === "practice";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function capitalize(phrase: string): string {
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}
