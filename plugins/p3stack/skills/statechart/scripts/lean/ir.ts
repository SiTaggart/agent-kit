export const FORMAT_VERSION = 1 as const;

export const SUPPORTED_LEAN = "v4.34.1" as const;

export const STANDARD_AXIOMS = ["propext", "Classical.choice", "Quot.sound"] as const;

export const COMPILER_AXIOMS = [
  "Lean.ofReduceBool",
  "Lean.ofReduceNat",
  "Lean.trustCompiler",
] as const;

export const LEMMA_NODES = 60;

export const PROOF_BLOCKS = 40;

export const BLOCK_LINES = 8;

export const BLOCK_HYPS = 3;

export const LINE_WIDTH = 64;

export type GoalId = number;

export type StepId = number;

export type Place = { column: number; line: number };

export type Span = { column: number; endColumn: number; endLine: number; line: number };

export type DeclKind =
  | "theorem"
  | "axiom"
  | "def"
  | "opaque"
  | "inductive"
  | "constructor"
  | "recursor"
  | "quot";

export const DECL_KINDS: ReadonlyArray<DeclKind> = [
  "theorem",
  "axiom",
  "def",
  "opaque",
  "inductive",
  "constructor",
  "recursor",
  "quot",
];

export type SorryUse = { at: Place | undefined; in?: string; synthetic: boolean };

export type Decl = {
  doc: string | undefined;
  group: Array<string>;
  isUserDef: boolean;
  kind: DeclKind;
  line: number | undefined;
  module: string;
  name: string;
  sorries: Array<SorryUse>;
  statement: string;
  userName: string;
  uses: Array<string>;
  visible: boolean;
};

export type Outside = {
  axioms: Array<string>;
  home: string;
  kind: DeclKind;
  name: string;
};

export type Hyp = { name: string; type: string; value: string | undefined };

export type GoalFinal = "assigned" | "open" | "gone";

export type GoalClosedBy = "proof" | "sorry" | "error" | undefined;

export type Goal = {
  closedBy: GoalClosedBy;
  final: GoalFinal;
  hyps: Array<number>;
  id: GoalId;
  tag: string | undefined;
  target: string;
};

export type Step = {
  id: StepId;
  kind: string;
  names: Array<string>;
  span: Span;
  text: string;
};

export type Event = {
  after: Array<GoalId>;
  assigned: Array<GoalId>;
  before: Array<GoalId>;
  children: Array<Event>;
  declared: Array<GoalId>;
  reach: Array<[GoalId, Array<GoalId>]>;
  step: StepId;
};

export type Root = { goal: GoalId; where: "body" | "term" | "termination" };

export type Script = {
  bodyText: string;
  events: Array<Event>;
  goals: Array<Goal>;
  hyps: Array<Hyp>;
  partial?: boolean;
  roots: Array<Root>;
  steps: Array<Step>;
};

export type Message = { at: Place; severity: "error" | "warning"; text: string };

export type Facts = {
  axioms: Array<string>;
  decls: Array<Decl>;
  file: string;
  format: 1;
  lean: string;
  messages: Array<Message>;
  module: string;
  outside: Array<Outside>;
  package: string | undefined;
  script: Script | undefined;
  target: string;
  targetSpan: Span;
};

export type Through = "proof" | "definition";

export type LemmaSorry = {
  at: Place | undefined;
  in: string;
  synthetic: boolean;
};

export type Lemma = {
  axioms: Array<string>;
  decl: Decl;
  library: Array<string>;
  sorries: Array<LemmaSorry>;
  to: Array<{ name: string; through: Through }>;
};

export type LemmaGraph = {
  lemmas: Map<string, Lemma>;
  reducedEdges: number;
  target: string;
};

export type DoubtKind = "sorry" | "error" | "axiom" | "native";

export type Doubt =
  | { at: Place | undefined; in: string; kind: "sorry" | "error" }
  | { kind: "axiom" | "native"; name: string };

export type Trust = {
  below: Map<string, Array<Doubt>>;
  own: Map<string, Array<Doubt>>;
  paths: Array<{ doubt: Doubt; path: Array<string> }>;
};

export type TrustStatus = "clean" | "sorry" | "error" | "axiom" | "native" | "restsOn";

export type BranchStatus = "clean" | "sorry" | "error" | "open" | "restsOn";

export type BudgetedLemmas = {
  cut: number;
  graph: LemmaGraph;
  hidden: Map<string, number>;
  kept: Set<string>;
  total: number;
};

export type Close = { opens: Array<GoalId>; step: StepId };

export type ProofTree = { closes: Map<GoalId, Close>; notes: Array<string>; roots: Array<Root> };

export type Mark = "sorry" | "error" | "open" | "restsOn";

export type Block = {
  entry: GoalId;
  errorLabel: string | undefined;
  inlined: Map<StepId, Array<string>>;
  into: Array<Block>;
  last: GoalId;
  marks: Set<Mark>;
  restsOnKinds?: Set<DoubtKind>;
  steps: Array<StepId>;
};

export type RootBlock = { block: Block; root: Root };

export type FoldedEntry = {
  entry: GoalId;
  errorLabel: string | undefined;
  inlined: Map<StepId, Array<string>>;
  last: GoalId;
  steps: Array<StepId>;
  tag: string | undefined;
};

export type Drawn = Omit<Block, "into"> & {
  differentGoals: boolean;
  foldedEntries: Array<FoldedEntry>;
  hidden: { cases: number; steps: number } | undefined;
  into: Array<Drawn>;
  tags: Array<string>;
  times: number;
};

export type RootDrawn = { block: Drawn; root: Root };

export type BudgetedBlocks = {
  hiddenBlocks: number;
  roots: Array<RootDrawn>;
  shownBlocks: number;
  totalBlocks: number;
};

export type Verdict = {
  clean: boolean;
  reasons: Array<string>;
};

export type LemmaViewInfo = {
  axioms: Array<string>;
  doc: string | undefined;
  isTarget: boolean;
  kind: DeclKind;
  library: Array<string>;
  line: number | undefined;
  module: string;
  name: string;
  shortName: string;
  statement: string;
  status: TrustStatus;
  userName: string;
};

export type LemmaViewAnswer =
  | { hide: true }
  | { group: string | undefined; hide: false; label: string };

export type BranchViewInfo = {
  caseTag: string | undefined;
  depth: number;
  goal: string;
  id: string;
  isLeaf: boolean;
  isRoot: boolean;
  lemmas: Array<string>;
  newHyps: Array<Hyp>;
  rawCaseTag: string | undefined;
  status: BranchStatus;
  tactics: Array<string>;
  times: number;
};

export type BranchViewAnswer = {
  detail: string | undefined;
  label: string;
};

export type CaseLabelInfo = {
  goal: string;
  id: string;
  isLeaf: boolean;
  parentTag: string | undefined;
  rawTag: string;
  status: BranchStatus;
};

export type LeanViewTitle = {
  lemmas: string | undefined;
  proof: string | undefined;
};

export const leanViewChecked: unique symbol = Symbol("leanViewChecked");

export type CheckedLeanView = {
  readonly branch: ((info: BranchViewInfo) => BranchViewAnswer | undefined) | undefined;
  readonly caseLabel: ((tag: string, info: CaseLabelInfo) => string | undefined) | undefined;
  readonly group: ((info: LemmaViewInfo) => string | null | undefined) | undefined;
  readonly [leanViewChecked]: true;
  readonly lemma: ((info: LemmaViewInfo) => LemmaViewAnswer | undefined) | undefined;
  readonly title: LeanViewTitle | undefined;
};

export type LemmaViewApplied = {
  graph: LemmaGraph;
  groups: Map<string, string | null>;
  hiddenCount: number;
  labels: Map<string, string>;
};

export type LeanCompileOptions = {
  tactics?: boolean;
  view?: CheckedLeanView;
};

export type FlowOutline = "box" | "round" | "hexagon" | "circle" | "stub";

export type FlowNode = {
  classes: Array<string>;
  id: string;
  lines: Array<string>;
  outline: FlowOutline;
};

export type FlowEdge = {
  dotted: boolean;
  from: string;
  label: string | undefined;
  thick: boolean;
  to: string;
};

export type Flow = {
  edges: Array<FlowEdge>;
  groups: Array<{ nodes: Array<string>; title: string }>;
  legend: Array<{ cls: string; text: string }>;
  nodes: Array<FlowNode>;
  title: string | undefined;
};

export type CompileOutput = {
  exit: 0 | 1;
  files: Map<string, string>;
  report: string;
};

const STANDARD_SET: ReadonlySet<string> = new Set(STANDARD_AXIOMS);

const COMPILER_SET: ReadonlySet<string> = new Set(COMPILER_AXIOMS);

const NATIVE_AXIOM_RE = /(?:^|\.)_native\.[^.]+\.ax(?:_\d+)?$/;

const STANDARD_CASE_TAGS = {
  cons: "Non-empty list",
  false: "When false",
  inl: "Left case",
  inr: "Right case",
  mp: "Forward",
  mpr: "Reverse",
  nil: "Empty list",
  succ: "Inductive step",
  true: "When true",
  zero: "Base case",
};

function standardCaseTag(segment: string): string {
  switch (segment) {
    case "cons":
      return STANDARD_CASE_TAGS.cons;
    case "false":
      return STANDARD_CASE_TAGS["false"];
    case "inl":
      return STANDARD_CASE_TAGS.inl;
    case "inr":
      return STANDARD_CASE_TAGS.inr;
    case "mp":
      return STANDARD_CASE_TAGS.mp;
    case "mpr":
      return STANDARD_CASE_TAGS.mpr;
    case "nil":
      return STANDARD_CASE_TAGS.nil;
    case "succ":
      return STANDARD_CASE_TAGS.succ;
    case "true":
      return STANDARD_CASE_TAGS["true"];
    case "zero":
      return STANDARD_CASE_TAGS.zero;
    default:
      return segment;
  }
}

export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const list = (items: ReadonlyArray<string>, join = "and"): string =>
  items.length <= 2
    ? items.join(` ${join} `)
    : `${items.slice(0, -1).join(", ")}, ${join} ${items.at(-1)}`;

export const isStandardAxiom = (name: string): boolean => STANDARD_SET.has(name);

export const isCompilerAxiom = (name: string): boolean => COMPILER_SET.has(name);

export const isNativeAxiom = (name: string): boolean =>
  COMPILER_SET.has(name) || NATIVE_AXIOM_RE.test(name);

export const isSyntheticNativeAx = (name: string): boolean => NATIVE_AXIOM_RE.test(name);

export const sortUnique = (items: Iterable<string>): Array<string> =>
  [...new Set(items)].sort(byText);

export const must = <K, V>(map: ReadonlyMap<K, V>, key: K): V => {
  const value = map.get(key);

  if (value === undefined) {
    throw new Error(`Missing key ${String(key)}.`);
  }

  return value;
};

export const append = <K, V>(map: Map<K, Array<V>>, key: K, value: V): void => {
  const listValue = map.get(key);

  if (listValue) {
    listValue.push(value);
  } else {
    map.set(key, [value]);
  }
};

export const edgeKey = (edge: { from: string; to: string }): string => `${edge.from}\0${edge.to}`;

export const shortName = (name: string): string => {
  const parts = name.split(".");

  return parts.at(-1) ?? name;
};

export const firstSentence = (doc: string): string => {
  const clean = doc.replaceAll(/\s+/g, " ").trim();
  const match = clean.match(/^(.+?[.!?])(?:\s|$)/);

  return match ? match[1] : clean;
};

export const clipLine = (text: string, width: number = LINE_WIDTH): string => {
  const clean = text.replaceAll(/\s+/g, " ").trim();
  const points = Array.from(clean);

  if (points.length <= width) {
    return clean;
  }

  const maxContent = Math.max(1, width - 1);

  if (points[maxContent] === " ") {
    return `${points
      .slice(0, maxContent)
      .join("")
      .replace(/[,:;([-]+$/, "")
      .trimEnd()}…`;
  }

  const slice = points.slice(0, maxContent);
  const lastSpace = slice.lastIndexOf(" ");

  if (lastSpace > 0) {
    return `${slice
      .slice(0, lastSpace)
      .join("")
      .replace(/[,:;([-]+$/, "")
      .trimEnd()}…`;
  }

  return `${slice.join("")}…`;
};

export const summarizeDoc = (doc: string, width: number = LINE_WIDTH): string => {
  const clean = firstSentence(doc).replaceAll("`", "").replaceAll(/\s+/g, " ").trim();
  const points = Array.from(clean);

  if (points.length <= width) {
    return clean;
  }

  const colonAt = clean.indexOf(": ");

  if (colonAt >= 0) {
    const prefix = clean.slice(0, colonAt).trimEnd();
    const prefixLen = Array.from(prefix).length;

    if (prefixLen >= 12 && prefixLen <= width) {
      return prefix;
    }
  }

  return clipLine(clean, width);
};

export const stripCasePrefix = (input: {
  ancestorTags: ReadonlyArray<string>;
  rawTag: string;
}): string => {
  let best = input.rawTag;
  let longest = -1;

  for (const anc of input.ancestorTags) {
    if (!anc) {
      continue;
    }

    const prefix = `${anc}.`;

    if (input.rawTag.startsWith(prefix) && prefix.length > longest) {
      longest = prefix.length;
      best = input.rawTag.slice(prefix.length);
    }
  }

  return best;
};

export const humanCaseTag = (tag: string): string =>
  tag
    .split(".")
    .map((segment) => standardCaseTag(segment))
    .join(" / ");

export const formatPlace = (at: Place | undefined): string => (at ? `${at.line}:${at.column}` : "");

export const placeLeq = (a: Place, b: Place): boolean =>
  a.line < b.line || (a.line === b.line && a.column <= b.column);

export const spanContainsPlace = (span: Span, at: Place): boolean =>
  placeLeq({ column: span.column, line: span.line }, at) &&
  placeLeq(at, { column: span.endColumn, line: span.endLine });

export const spanContainsSpan = (outer: Span, inner: Span): boolean =>
  placeLeq(
    { column: outer.column, line: outer.line },
    { column: inner.column, line: inner.line },
  ) &&
  placeLeq(
    { column: inner.endColumn, line: inner.endLine },
    { column: outer.endColumn, line: outer.endLine },
  );

export const spanStrictlyInside = (outer: Span, inner: Span): boolean =>
  spanContainsSpan(outer, inner) &&
  (outer.line !== inner.line ||
    outer.column !== inner.column ||
    outer.endLine !== inner.endLine ||
    outer.endColumn !== inner.endColumn);

export const spanSize = (span: Span): number =>
  (span.endLine - span.line) * 10_000 + (span.endColumn - span.column);

export const hasSubtreeMark = <T extends { into: ReadonlyArray<T>; marks: ReadonlySet<Mark> }>(
  block: T,
): boolean => {
  if (block.marks.size > 0) {
    return true;
  }

  for (const child of block.into) {
    if (hasSubtreeMark(child)) {
      return true;
    }
  }

  return false;
};

export const trustStatusOf = (input: {
  below: ReadonlyArray<Doubt>;
  own: ReadonlyArray<Doubt>;
}): TrustStatus => {
  if (input.own.some((d) => d.kind === "error")) {
    return "error";
  }

  if (input.own.some((d) => d.kind === "sorry")) {
    return "sorry";
  }

  if (input.own.some((d) => d.kind === "native")) {
    return "native";
  }

  if (input.own.some((d) => d.kind === "axiom")) {
    return "axiom";
  }

  if (input.below.length > 0) {
    return "restsOn";
  }

  return "clean";
};

export const branchStatusOf = (marks: ReadonlySet<Mark>): BranchStatus => {
  if (marks.has("error")) {
    return "error";
  }

  if (marks.has("sorry")) {
    return "sorry";
  }

  if (marks.has("open")) {
    return "open";
  }

  if (marks.has("restsOn")) {
    return "restsOn";
  }

  return "clean";
};

export const doubtKey = (d: Doubt): string => {
  switch (d.kind) {
    case "sorry":
    case "error":
      return `${d.kind}\0${d.in}\0${d.at ? `${d.at.line}:${d.at.column}` : ""}`;
    case "axiom":
    case "native":
      return `${d.kind}\0${d.name}`;
    default: {
      const _exhaustive: never = d;

      return _exhaustive;
    }
  }
};

export const formatDoubt = (d: Doubt): string => {
  switch (d.kind) {
    case "sorry":
      return d.at
        ? `unproven gap (sorry) in ${d.in} (${d.at.line}:${d.at.column})`
        : `unproven gap (sorry) in ${d.in}`;
    case "error":
      return d.at
        ? `failing step in ${d.in} (${d.at.line}:${d.at.column})`
        : `failing step in ${d.in}`;
    case "native":
      return `unchecked native code (${d.name})`;
    case "axiom":
      return `custom axiom ${d.name}`;
    default: {
      const _exhaustive: never = d;

      return _exhaustive;
    }
  }
};
