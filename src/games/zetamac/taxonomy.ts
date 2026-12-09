import type { ZetamacOp } from "./payload";

/**
 * Skill taxonomy for Zetamac.
 *
 * A problem is the shown triple `(op, a, b)`. The true result is computed from
 * that triple, so a mistyped `answer` still belongs to the skill on screen,
 * and rows that predate this analysis still classify.
 *
 * A problem lands in every skill whose rule matches. `7 × 12` is both
 * "Multiplying by 7" and "Multiplying by 12". Order does not matter for
 * addition or multiplication: `8 × 9` and `9 × 8` are the same fact.
 *
 * Addition
 * - Two-digit addition with carrying — both addends are 10–99 and some
 *   column sums to 10 or more (ones or tens).
 * - Two-digit addition without carrying — both addends are 10–99 and no
 *   column carries.
 * - Three-digit addition — at least one addend is 100–999.
 * - Adding numbers ending in 8 or 9 — at least one addend ends in 8 or 9.
 * - Adding a single digit to a larger number — one addend is 1–9 and the
 *   other is 10 or more.
 * - Single-digit addition — both addends are 0–9.
 * - Adding a multiple of 10 — one addend is 10, 20, 30, …
 *
 * Subtraction (a is the minuend, b is the subtrahend, a ≥ b)
 * - Subtraction with borrowing — some column of a is smaller than b.
 * - Subtraction without borrowing — no column borrows, and a is at least 10.
 * - Subtracting numbers ending in 8 or 9 — b ends in 8 or 9.
 * - Subtracting from a multiple of 10 — a is 10, 20, 30, …
 * - Subtracting a single digit — b is 1–9 and a is 10 or more.
 *
 * Multiplication (either factor)
 * - Multiplying by n — n is 2 through 12 and either factor equals n.
 * - Single-digit times a two-digit number — one factor is 2–9 and the other
 *   is 10–99. Times-table products such as 7 × 12 match this too.
 * - Two-digit multiplication — both factors are 10–99.
 * - Multiplying by a multiple of 10 — either factor is 10, 20, 30, …
 * - Squaring — both factors are equal and at least 2.
 *
 * Division (b is the divisor, and a divides evenly)
 * - Dividing by n — n is 2 through 12 and the divisor is n.
 * - Dividing by a two-digit number — the divisor is 10–99.
 * - Dividing by a multiple of 10 — the divisor is 10, 20, 30, …
 */

export type SkillGroup = "add" | "sub" | "mul" | "div";

export interface SkillCategory {
  id: string;
  label: string;
  group: SkillGroup;
  blurb: string;
}

export interface FactProblem {
  op: ZetamacOp;
  a: number;
  b: number;
  expected: number;
}

export const SKILL_GROUPS: readonly { id: SkillGroup; label: string }[] = [
  { id: "add", label: "Addition" },
  { id: "sub", label: "Subtraction" },
  { id: "mul", label: "Multiplication" },
  { id: "div", label: "Division" },
];

const TABLE = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

interface SkillDef extends SkillCategory {
  match: (problem: FactProblem) => boolean;
  pool: () => FactProblem[];
}

const DEFS: readonly SkillDef[] = [
  {
    id: "add-two-digit-carry",
    label: "Two-digit addition with carrying",
    group: "add",
    blurb: "Both addends are 10–99, and a column sums to 10 or more.",
    match: (problem) =>
      problem.op === "add" &&
      twoDigit(problem.a) &&
      twoDigit(problem.b) &&
      columnsCarry(problem.a, problem.b),
    pool: twoDigitCarryPool,
  },
  {
    id: "add-two-digit-no-carry",
    label: "Two-digit addition without carrying",
    group: "add",
    blurb: "Both addends are 10–99, and no column carries.",
    match: (problem) =>
      problem.op === "add" &&
      twoDigit(problem.a) &&
      twoDigit(problem.b) &&
      !columnsCarry(problem.a, problem.b),
    pool: twoDigitNoCarryPool,
  },
  {
    id: "add-three-digit",
    label: "Three-digit addition",
    group: "add",
    blurb: "At least one addend is 100–999.",
    match: (problem) =>
      problem.op === "add" && (threeDigit(problem.a) || threeDigit(problem.b)),
    pool: threeDigitAddPool,
  },
  {
    id: "add-ending-8-9",
    label: "Adding numbers ending in 8 or 9",
    group: "add",
    blurb: "At least one addend ends in 8 or 9.",
    match: (problem) =>
      problem.op === "add" && (endsIn8or9(problem.a) || endsIn8or9(problem.b)),
    pool: endingAddPool,
  },
  {
    id: "add-single-onto-larger",
    label: "Adding a single digit to a larger number",
    group: "add",
    blurb: "One addend is 1–9 and the other is 10 or more.",
    match: (problem) =>
      problem.op === "add" &&
      ((singleDigit(problem.a) && problem.b >= 10) ||
        (singleDigit(problem.b) && problem.a >= 10)),
    pool: singleOntoLargerPool,
  },
  {
    id: "add-single",
    label: "Single-digit addition",
    group: "add",
    blurb: "Both addends are 0–9.",
    match: (problem) =>
      problem.op === "add" && inRange(problem.a, 0, 9) && inRange(problem.b, 0, 9),
    pool: singleAddPool,
  },
  {
    id: "add-multiple-of-10",
    label: "Adding a multiple of 10",
    group: "add",
    blurb: "One addend is 10, 20, 30, and so on.",
    match: (problem) =>
      problem.op === "add" && (multipleOf10(problem.a) || multipleOf10(problem.b)),
    pool: multipleOf10AddPool,
  },
  {
    id: "sub-borrow",
    label: "Subtraction with borrowing",
    group: "sub",
    blurb: "A column of the minuend is smaller than the subtrahend.",
    match: (problem) =>
      problem.op === "sub" && problem.a >= problem.b && columnsBorrow(problem.a, problem.b),
    pool: borrowPool,
  },
  {
    id: "sub-no-borrow",
    label: "Subtraction without borrowing",
    group: "sub",
    blurb: "No column borrows, and the minuend is at least 10.",
    match: (problem) =>
      problem.op === "sub" &&
      problem.a >= 10 &&
      problem.a >= problem.b &&
      !columnsBorrow(problem.a, problem.b),
    pool: noBorrowPool,
  },
  {
    id: "sub-ending-8-9",
    label: "Subtracting numbers ending in 8 or 9",
    group: "sub",
    blurb: "The number being subtracted ends in 8 or 9.",
    match: (problem) =>
      problem.op === "sub" && problem.a >= problem.b && endsIn8or9(problem.b),
    pool: endingSubPool,
  },
  {
    id: "sub-from-multiple-of-10",
    label: "Subtracting from a multiple of 10",
    group: "sub",
    blurb: "The minuend is 10, 20, 30, and so on.",
    match: (problem) =>
      problem.op === "sub" &&
      problem.a >= problem.b &&
      multipleOf10(problem.a) &&
      problem.b > 0,
    pool: fromMultipleOf10Pool,
  },
  {
    id: "sub-single-digit",
    label: "Subtracting a single digit",
    group: "sub",
    blurb: "Subtracting 1–9 from a number 10 or larger.",
    match: (problem) =>
      problem.op === "sub" && problem.a >= 10 && singleDigit(problem.b) && problem.a >= problem.b,
    pool: singleSubPool,
  },
  ...TABLE.map((n) => mulBy(n)),
  {
    id: "mul-single-two-digit",
    label: "Single-digit times a two-digit number",
    group: "mul",
    blurb: "One factor is 2–9 and the other is 10–99.",
    match: (problem) => problem.op === "mul" && singleTimesTwoDigit(problem.a, problem.b),
    pool: singleTwoDigitMulPool,
  },
  {
    id: "mul-two-digit",
    label: "Two-digit multiplication",
    group: "mul",
    blurb: "Both factors are 10–99.",
    match: (problem) => problem.op === "mul" && twoDigit(problem.a) && twoDigit(problem.b),
    pool: twoDigitMulPool,
  },
  {
    id: "mul-by-multiple-of-10",
    label: "Multiplying by a multiple of 10",
    group: "mul",
    blurb: "One factor is 10, 20, 30, and so on.",
    match: (problem) =>
      problem.op === "mul" && (multipleOf10(problem.a) || multipleOf10(problem.b)),
    pool: multipleOf10MulPool,
  },
  {
    id: "mul-squares",
    label: "Squaring",
    group: "mul",
    blurb: "Both factors are the same number, 2 or more.",
    match: (problem) => problem.op === "mul" && problem.a === problem.b && problem.a >= 2,
    pool: squaresPool,
  },
  ...TABLE.map((n) => divBy(n)),
  {
    id: "div-by-two-digit",
    label: "Dividing by a two-digit number",
    group: "div",
    blurb: "The divisor is 10–99, and the quotient is a whole number.",
    match: (problem) => problem.op === "div" && twoDigit(problem.b),
    pool: twoDigitDivPool,
  },
  {
    id: "div-by-multiple-of-10",
    label: "Dividing by a multiple of 10",
    group: "div",
    blurb: "The divisor is 10, 20, 30, and so on.",
    match: (problem) => problem.op === "div" && multipleOf10(problem.b),
    pool: multipleOf10DivPool,
  },
];

export const SKILL_CATEGORIES: readonly SkillCategory[] = DEFS.map(({ id, label, group, blurb }) => ({
  id,
  label,
  group,
  blurb,
}));

const BY_ID = new Map(DEFS.map((skill) => [skill.id, skill]));

export function skillById(id: string): SkillCategory | undefined {
  const skill = BY_ID.get(id);
  if (!skill) return undefined;
  return { id: skill.id, label: skill.label, group: skill.group, blurb: skill.blurb };
}

export function categoriesInGroup(group: SkillGroup): readonly SkillCategory[] {
  return SKILL_CATEGORIES.filter((skill) => skill.group === group);
}

/** Every skill this problem belongs to, in taxonomy order. */
export function classify(problem: FactProblem): SkillCategory[] {
  const matched: SkillCategory[] = [];
  for (const skill of DEFS) {
    if (skill.match(problem)) {
      matched.push({ id: skill.id, label: skill.label, group: skill.group, blurb: skill.blurb });
    }
  }
  return matched;
}

export function classifyIds(problem: FactProblem): string[] {
  return classify(problem).map((skill) => skill.id);
}

/**
 * Addition and multiplication ignore operand order, so 8 × 9 and 9 × 8 share
 * a fact. Subtraction and division keep the shown order.
 */
export function factKey(problem: Pick<FactProblem, "op" | "a" | "b">): string {
  if (problem.op === "add" || problem.op === "mul") {
    const low = Math.min(problem.a, problem.b);
    const high = Math.max(problem.a, problem.b);
    return `${problem.op}|${low}|${high}`;
  }
  return `${problem.op}|${problem.a}|${problem.b}`;
}

const poolCache = new Map<string, readonly FactProblem[]>();

/** Finite drill set for a skill. Every item matches that skill. */
export function problemsForCategory(id: string): readonly FactProblem[] {
  const cached = poolCache.get(id);
  if (cached) return cached;
  const skill = BY_ID.get(id);
  if (!skill) return [];
  const pool = uniqueProblems(skill.pool());
  poolCache.set(id, pool);
  return pool;
}

/**
 * Read the shown problem from a logged payload.
 * Only `op`, `a`, and `b` are required. The result is recomputed.
 */
export function problemFromPayload(payload: unknown): FactProblem | null {
  if (!isRecord(payload)) return null;
  const op = payload.op;
  if (op !== "add" && op !== "sub" && op !== "mul" && op !== "div") return null;
  if (!isWhole(payload.a) || !isWhole(payload.b)) return null;
  const expected = evaluate(op, payload.a, payload.b);
  if (expected == null) return null;
  return { op, a: payload.a, b: payload.b, expected };
}

/** Missing `mode` is a sprint, which is every row logged before drills existed. */
export function playModeOf(payload: unknown): "sprint" | "drill" {
  if (isRecord(payload) && payload.mode === "drill") return "drill";
  return "sprint";
}

export function drillCategoryOf(payload: unknown): string | null {
  if (!isRecord(payload) || payload.mode !== "drill") return null;
  if (typeof payload.category !== "string" || !BY_ID.has(payload.category)) return null;
  return payload.category;
}

export function evaluate(op: ZetamacOp, a: number, b: number): number | null {
  if (!isWhole(a) || !isWhole(b)) return null;
  if (op === "add") return a + b;
  if (op === "sub") return a - b;
  if (op === "mul") return a * b;
  if (b === 0 || a % b !== 0) return null;
  return a / b;
}

function mulBy(n: number): SkillDef {
  return {
    id: `mul-by-${n}`,
    label: `Multiplying by ${n}`,
    group: "mul",
    blurb: `Either factor is ${n}.`,
    match: (problem) => problem.op === "mul" && (problem.a === n || problem.b === n),
    pool: () => timesTable("mul", n),
  };
}

function divBy(n: number): SkillDef {
  return {
    id: `div-by-${n}`,
    label: `Dividing by ${n}`,
    group: "div",
    blurb: `The divisor is ${n}, and the quotient is a whole number.`,
    match: (problem) => problem.op === "div" && problem.b === n,
    pool: () => timesTable("div", n),
  };
}

function timesTable(op: "mul" | "div", n: number): FactProblem[] {
  const others = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 16, 20, 25];
  const problems: FactProblem[] = [];
  for (const other of others) {
    if (op === "mul") {
      problems.push(make("mul", n, other));
      if (other !== n) problems.push(make("mul", other, n));
    } else {
      problems.push(make("div", n * other, n));
    }
  }
  return problems;
}

function twoDigitCarryPool(): FactProblem[] {
  return withSwaps(
    zipPairs(
      [
        [1, 2],
        [2, 4],
        [3, 5],
        [4, 1],
        [5, 3],
        [6, 8],
        [7, 2],
        [8, 6],
        [9, 4],
        [2, 7],
        [3, 9],
        [5, 5],
      ],
      [
        [2, 9],
        [3, 8],
        [3, 9],
        [4, 7],
        [4, 8],
        [5, 6],
        [5, 8],
        [6, 7],
        [6, 9],
        [7, 7],
        [8, 8],
        [9, 9],
      ],
      (tens, ones) => [tens[0] * 10 + ones[0], tens[1] * 10 + ones[1]],
    ).map(([a, b]) => make("add", a, b)),
  );
}

function twoDigitNoCarryPool(): FactProblem[] {
  return withSwaps(
    zipPairs(
      [
        [1, 2],
        [2, 3],
        [1, 4],
        [3, 2],
        [4, 5],
        [2, 1],
        [3, 4],
        [5, 3],
        [1, 7],
        [4, 4],
        [6, 2],
        [3, 5],
      ],
      [
        [1, 2],
        [1, 3],
        [2, 4],
        [2, 5],
        [3, 1],
        [3, 4],
        [4, 5],
        [1, 6],
        [2, 2],
        [4, 4],
        [5, 3],
        [6, 1],
      ],
      (tens, ones) => [tens[0] * 10 + ones[0], tens[1] * 10 + ones[1]],
    ).map(([a, b]) => make("add", a, b)),
  );
}

function threeDigitAddPool(): FactProblem[] {
  return pairs(
    "add",
    [108, 129, 146, 207, 250, 318, 409, 512, 640, 735, 812, 960],
    [23, 48, 75, 19, 36, 80, 54, 67, 12, 41, 28, 90],
  ).concat(
    pairs(
      "add",
      [128, 250, 409, 512, 630, 748, 155, 273, 384, 491, 560, 672],
      [346, 175, 318, 269, 185, 156, 64, 88, 27, 39, 40, 15],
    ),
  );
}

function endingAddPool(): FactProblem[] {
  return pairs(
    "add",
    [8, 9, 18, 19, 28, 29, 38, 39, 48, 49, 58, 59, 68, 69, 78, 79, 88, 89, 98, 99, 8, 19, 29, 48],
    [3, 6, 7, 14, 25, 30, 42, 56, 5, 12, 17, 40, 4, 13, 22, 31, 15, 26, 33, 44, 51, 60, 16, 27],
  );
}

function singleOntoLargerPool(): FactProblem[] {
  return pairs(
    "add",
    [3, 4, 5, 6, 7, 8, 9, 8, 6, 4, 9, 7, 2, 5, 3, 8, 9, 4, 6, 7, 5, 2, 8, 3],
    [16, 27, 30, 45, 54, 63, 72, 81, 19, 28, 36, 90, 14, 22, 41, 53, 67, 85, 99, 18, 24, 33, 46, 70],
  );
}

function singleAddPool(): FactProblem[] {
  const problems: FactProblem[] = [];
  for (let a = 2; a <= 9; a += 1) {
    for (let b = a; b <= 9; b += 1) {
      problems.push(make("add", a, b));
      if (a !== b) problems.push(make("add", b, a));
    }
  }
  return problems;
}

function multipleOf10AddPool(): FactProblem[] {
  return pairs(
    "add",
    [10, 20, 30, 40, 50, 60, 70, 80, 90, 10, 20, 40, 50, 30, 60, 80, 70, 90, 10, 50, 20, 40, 30, 60],
    [4, 7, 8, 13, 16, 25, 32, 47, 9, 18, 21, 6, 15, 28, 33, 12, 5, 19, 24, 36, 42, 11, 27, 3],
  );
}

function borrowPool(): FactProblem[] {
  return pairs("sub", [
    52, 80, 63, 41, 90, 34, 70, 100, 51, 82, 43, 61, 30, 94, 72, 85, 23, 64, 200, 150, 101, 55, 42, 73,
  ], [
    17, 46, 28, 19, 37, 18, 25, 38, 16, 29, 27, 15, 14, 56, 38, 47, 8, 9, 85, 76, 9, 18, 27, 48,
  ]);
}

function noBorrowPool(): FactProblem[] {
  return pairs("sub", [
    59, 48, 76, 87, 99, 68, 40, 57, 86, 39, 75, 64, 98, 28, 150, 200, 89, 37, 46, 95, 18, 69, 84, 77,
  ], [
    23, 15, 34, 21, 45, 32, 20, 14, 31, 12, 25, 33, 46, 13, 40, 100, 54, 16, 22, 41, 7, 35, 52, 31,
  ]);
}

function endingSubPool(): FactProblem[] {
  return pairs("sub", [
    20, 30, 25, 42, 50, 63, 70, 81, 100, 100, 46, 57, 64, 35, 88, 90, 23, 74, 120, 200, 15, 16, 67, 53,
  ], [
    8, 9, 8, 19, 18, 29, 38, 49, 8, 29, 18, 9, 28, 19, 39, 48, 8, 59, 38, 99, 8, 9, 48, 19,
  ]);
}

function fromMultipleOf10Pool(): FactProblem[] {
  return pairs("sub", [
    20, 30, 40, 50, 60, 70, 80, 90, 100, 100, 40, 60, 80, 90, 30, 50, 70, 20, 200, 300, 80, 90, 40, 60,
  ], [
    7, 8, 13, 26, 15, 34, 47, 28, 37, 64, 19, 42, 25, 61, 14, 9, 18, 12, 85, 140, 8, 9, 25, 33,
  ]);
}

function singleSubPool(): FactProblem[] {
  return pairs("sub", [
    12, 15, 18, 21, 24, 30, 36, 42, 47, 53, 60, 71, 80, 94, 100, 16, 27, 33, 44, 58, 65, 79, 86, 92,
  ], [
    3, 4, 5, 6, 7, 8, 9, 2, 8, 6, 5, 4, 7, 9, 8, 9, 3, 6, 5, 9, 7, 4, 8, 3,
  ]);
}

function singleTwoDigitMulPool(): FactProblem[] {
  return withSwaps(
    grid("mul", [4, 7, 8, 9], [16, 18, 19, 24, 27, 36]).concat(
      grid("mul", [3, 6], [14, 23, 28, 32]),
    ),
  );
}

function twoDigitMulPool(): FactProblem[] {
  return withSwaps(
    [
      [12, 13],
      [12, 15],
      [14, 14],
      [15, 16],
      [16, 18],
      [18, 12],
      [21, 11],
      [22, 15],
      [24, 12],
      [25, 12],
      [25, 16],
      [16, 16],
      [13, 17],
      [19, 12],
      [23, 14],
      [26, 12],
      [15, 24],
      [18, 18],
      [14, 22],
      [16, 25],
      [17, 13],
      [28, 12],
      [32, 11],
      [15, 15],
    ].map(([a, b]) => make("mul", a, b)),
  );
}

function multipleOf10MulPool(): FactProblem[] {
  return withSwaps(grid("mul", [3, 4, 5, 6, 7, 8, 9, 12], [10, 20, 50]));
}

function squaresPool(): FactProblem[] {
  return [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 20, 25].map((n) => make("mul", n, n));
}

function twoDigitDivPool(): FactProblem[] {
  return divisionPool([12, 15, 16, 18, 20, 24, 25], [3, 4, 5, 6]);
}

function multipleOf10DivPool(): FactProblem[] {
  return divisionPool([10, 20, 30, 40, 50], [2, 3, 4, 5, 6, 8]);
}

function divisionPool(divisors: readonly number[], quotients: readonly number[]): FactProblem[] {
  const problems: FactProblem[] = [];
  for (const divisor of divisors) {
    for (const quotient of quotients) problems.push(make("div", divisor * quotient, divisor));
  }
  return problems;
}

function grid(op: "mul" | "div", left: readonly number[], right: readonly number[]): FactProblem[] {
  const problems: FactProblem[] = [];
  for (const a of left) {
    for (const b of right) problems.push(make(op, a, b));
  }
  return problems;
}

function pairs(op: ZetamacOp, left: readonly number[], right: readonly number[]): FactProblem[] {
  const count = Math.min(left.length, right.length);
  const problems: FactProblem[] = [];
  for (let i = 0; i < count; i += 1) problems.push(make(op, left[i], right[i]));
  return problems;
}

function zipPairs(
  left: readonly [number, number][],
  right: readonly [number, number][],
  map: (a: [number, number], b: [number, number]) => [number, number],
): [number, number][] {
  const count = Math.min(left.length, right.length);
  const out: [number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(map(left[i], right[i]));
    out.push(map(left[i], right[(i + 5) % count]));
  }
  return out;
}

function uniqueProblems(problems: readonly FactProblem[]): FactProblem[] {
  const seen = new Set<string>();
  const out: FactProblem[] = [];
  for (const problem of problems) {
    const key = `${problem.op}|${problem.a}|${problem.b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(problem);
  }
  return out;
}

function withSwaps(problems: readonly FactProblem[]): FactProblem[] {
  const out: FactProblem[] = [];
  for (const problem of problems) {
    out.push(problem);
    if ((problem.op === "add" || problem.op === "mul") && problem.a !== problem.b) {
      out.push({ ...problem, a: problem.b, b: problem.a });
    }
  }
  return out;
}

function make(op: ZetamacOp, a: number, b: number): FactProblem {
  const expected = evaluate(op, a, b);
  if (expected == null) throw new Error(`Cannot build ${op} ${a}, ${b}`);
  return { op, a, b, expected };
}

export function columnsCarry(a: number, b: number): boolean {
  let left = Math.abs(a);
  let right = Math.abs(b);
  while (left > 0 || right > 0) {
    if ((left % 10) + (right % 10) >= 10) return true;
    left = Math.floor(left / 10);
    right = Math.floor(right / 10);
  }
  return false;
}

export function columnsBorrow(minuend: number, subtrahend: number): boolean {
  if (minuend < subtrahend || minuend < 0 || subtrahend < 0) return false;
  let left = minuend;
  let right = subtrahend;
  while (left > 0 || right > 0) {
    if (left % 10 < right % 10) return true;
    left = Math.floor(left / 10);
    right = Math.floor(right / 10);
  }
  return false;
}

function twoDigit(value: number): boolean {
  return value >= 10 && value <= 99;
}

function threeDigit(value: number): boolean {
  return value >= 100 && value <= 999;
}

function singleDigit(value: number): boolean {
  return value >= 1 && value <= 9;
}

function endsIn8or9(value: number): boolean {
  const digit = Math.abs(value) % 10;
  return digit === 8 || digit === 9;
}

function multipleOf10(value: number): boolean {
  return value >= 10 && value % 10 === 0;
}

function inRange(value: number, min: number, max: number): boolean {
  return value >= min && value <= max;
}

function singleTimesTwoDigit(a: number, b: number): boolean {
  return (inRange(a, 2, 9) && twoDigit(b)) || (inRange(b, 2, 9) && twoDigit(a));
}

function isWhole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
