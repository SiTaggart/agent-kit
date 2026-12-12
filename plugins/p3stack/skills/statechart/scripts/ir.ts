import { isJson, isStringArray } from "./json.ts";
import type { ViewResult } from "./dynamic.ts";

export type Value =
  | boolean
  | number
  | string
  | { kind: "model"; name: string }
  | { kind: "set"; members: Array<Value> }
  | { hi: number; kind: "interval"; lo: number }
  | {
      keys: Array<Value>;
      kind: "function";
      printedAs: "tuple" | "record" | "pairs";
      values: Array<Value>;
    };

export type Vars = { [name: string]: Value };

export type Rule = { kind: "invariant" | "deadlock" | "property"; name: string };

type StateBase = { breaks: Array<Rule>; start: boolean; vars: Vars };

export type PastState = StateBase & { ends: Array<Rule>; excluded: boolean; past: true };

export type State =
  | (StateBase & { ends?: Array<Rule>; excluded?: undefined; past?: undefined })
  | PastState;

export type Step = { action: string; from: string; to: string };

export type Graph = { states: Map<string, State>; steps: Array<Step> };

export type PathStep = { action: string; state: string; step: Step };

export type Output = Iterable<Uint8Array>;

export type Lasso = {
  loop: number | undefined;
  path: Array<PathStep>;
  start: string;
  stutters: boolean;
};

export type Mark = { broken: Array<string>; values: Array<Value> };

export type Past = Map<string, Set<Rule>>;

export type TraceState = { action: string; vars: Vars };

export type Trace = {
  loop: number | undefined;
  seq: Array<{ action: string; vars: Vars | undefined }>;
};

export type Find<Id> = (values: Array<Value>) => Id | undefined;

export type Bug = {
  loop?: number;
  path: Array<PathStep>;
  rule: Rule;
  start: string;
  stutters?: boolean;
};

export type ConfigSection = { key: string; line: number; tokens: Array<string> };

export type Config = {
  actionConstraints: Array<string>;
  checkDeadlock?: boolean;
  constraints: Array<string>;
  init?: string;
  invariants: Array<string>;
  next?: string;
  properties: Array<string>;
  sections: Array<ConfigSection>;
  spec?: string;
  symmetry?: string;
  type?: string;
  typeConstraint?: string;
  view?: string;
};

export type Spec = {
  deadlock: boolean;
  invariants: Array<string>;
  module: string;
  properties: Array<string>;
  variables: Array<string>;
  written: Array<ConfigSection>;
};

export type Message = { beforeMarker?: string; body: Array<Part>; code: number; level: number };

export type Line = string;

export type Part = Line | Message;

export const EC = {
  TLC_ACTION_PROPERTY_VIOLATED_BEHAVIOR: 2112,
  TLC_BACK_TO_STATE: 2122,
  TLC_DEADLOCK_REACHED: 2114,
  TLC_FINISHED: 2186,
  TLC_INIT_GENERATED1: 2190,
  TLC_INIT_GENERATED2: 2191,
  TLC_INVARIANT_VIOLATED_BEHAVIOR: 2110,
  TLC_INVARIANT_VIOLATED_INITIAL: 2107,
  TLC_PROGRESS_STATS: 2200,
  TLC_PROPERTY_VIOLATED_INITIAL: 2108,
  TLC_SANY_END: 2219,
  TLC_SANY_START: 2220,
  TLC_STATE_PRINT2: 2217,
  TLC_STATE_PRINT3: 2218,
  TLC_STATS: 2199,
  TLC_TEMPORAL_PROPERTY_VIOLATED: 2116,
} as const;

export const LEVEL = { ERROR: 1, NONE: 0, STATE: 4, TLCBUG: 2, WARNING: 3 } as const;

export type Outcome = "broken" | "holds" | "not checked";

export type Verdict = {
  messages: Iterable<Part> | undefined;
  outcome: Outcome;
  rule: Rule;
};

export type Property = Verdict & { bug: Lasso | undefined; initialOnly: boolean };

export type Stop = { message: string; status: number | null };

export type CheckResult = {
  drawing: { status: number | null } | undefined;
  exit: 0 | 1 | 2;
  graph: Graph;
  messages: Iterable<Part>;
  paths: Array<Bug> | undefined;
  properties: Array<Property>;
  rules: Array<Verdict>;
  spec: Spec & { folder: string };
  states: { complete: boolean; cut: boolean; distinct: number; initial: number };
  stop: Stop | undefined;
};

export const RERUN_STATES = 100_000;

export const CHART_STATES = 500;

export type View = {
  colors?: { [group: string]: string };
  group?: (vars: Vars) => ViewResult;
  state?: (vars: Vars) => ViewResult;
  step?: (action: string, from: Vars, to: Vars) => ViewResult;
  title?: string;
};

export const checked = Symbol("checked");

export type CheckedView = View & { readonly [checked]: true };

export type RegionPaths = { [region: string]: Array<string> };

export type Walk = {
  action: Int32Array;
  depth: Int32Array;
  from: Int32Array;
  ids: Array<string>;
  index: Map<string, number>;
  nameOf: Array<string>;
  nameRank: Int32Array;
  reached: Int32Array;
  starts: Array<number>;
  states: Array<State>;
  to: Int32Array;
  via: Int32Array;
};

export type Hidden = null;

export type Answers = {
  group: (i: number) => ViewResult;
  labels: Array<string | Hidden>;
  names: Array<string>;
  regionPaths: Array<RegionPaths>;
};

export type Labels = Answers & {
  drawnLabels: Array<string>;
  keys: Array<Array<string>>;
  kinds: Array<Int32Array>;
  notes: Array<string>;
  pathStepIndex: Map<Step, number>;
  pathSteps: Uint8Array;
  sizes: Array<number>;
  sorted: Int32Array;
  together: Set<string>;
};

export type Story = Array<{ state: RegionPaths; step?: string }>;

export type ChartState = {
  breaks: Array<{ always: boolean; rule: Rule }>;
  group: ViewResult;
  lead: boolean;
  members: Array<number>;
  path: Array<string>;
  repeats: boolean;
  start: boolean;
  works: boolean;
};

export type Condition =
  | { kind: "and" | "or"; otherKeys: Array<Set<string>> }
  | { kind: "tuples"; otherTuples: Set<string> };

export type Arrow = {
  condition: Condition;
  from: string;
  label: string;
  to: string;
  when?: string;
};

export type ChartStep = {
  from: Array<string>;
  label: string;
  to: Array<string>;
  when: string | undefined;
};

export type Region = {
  arrows: Array<Arrow>;
  name: string;
  states: Array<ChartState>;
  steps: Array<ChartStep>;
};

export type Chart = {
  colors: { [group: string]: string };
  inside: number;
  lie?: string;
  loops: Array<string>;
  notes: Array<string>;
  paths: Array<string>;
  quiet: number;
  regions: Array<Region>;
  title: string | undefined;
};

export function isBooleanValue(value: Value): value is boolean {
  return typeof value === "boolean";
}

export function isNumberValue(value: Value): value is number {
  return typeof value === "number";
}

export function isStringValue(value: Value): value is string {
  return typeof value === "string";
}

export function isSetValue(value: Value): value is Extract<Value, { kind: "set" }> {
  return (
    !isBooleanValue(value) && !isNumberValue(value) && !isStringValue(value) && value.kind === "set"
  );
}

export function isLine(part: Part): part is Line {
  return typeof part === "string";
}

export const PART = 1 << 24;

export const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const list = (items: Array<string>, and = "and") =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${and} ${items.at(-1)}`;

const ESCAPES = {
  "\n": String.raw`\n`,
  "\t": String.raw`\t`,
  "\r": String.raw`\r`,
  "\f": String.raw`\f`,
  '"': String.raw`\"`,
  "\\": String.raw`\\`,
};

function escapeOf(char: string): string {
  switch (char) {
    case "\n":
      return ESCAPES["\n"];
    case "\t":
      return ESCAPES["\t"];
    case "\r":
      return ESCAPES["\r"];
    case "\f":
      return ESCAPES["\f"];
    case '"':
      return ESCAPES['"'];
    case "\\":
      return ESCAPES["\\"];
    default:
      return char;
  }
}

const quote = (s: string) => `"${s.replaceAll(/["\\\n\t\r\f]/g, escapeOf)}"`;

const joined = (items: Array<Value>, sep: string) => {
  let s = "";

  for (let i = 0; i < items.length; i++) {
    s += (i ? sep : "") + show(items[i]);
  }

  return s;
};

export const show = (v: Value): string => {
  if (isBooleanValue(v)) {
    return v ? "TRUE" : "FALSE";
  }

  if (isNumberValue(v)) {
    return String(v);
  }

  if (isStringValue(v)) {
    return quote(v);
  }

  switch (v.kind) {
    case "model":
      return v.name;
    case "interval":
      return `${v.lo}..${v.hi}`;
    case "set":
      return `{${joined(v.members, ", ")}}`;
    case "function": {
      if (v.printedAs === "tuple") {
        return `<<${joined(v.values, ", ")}>>`;
      }

      const record = v.printedAs === "record";
      let s = record ? "[" : "(";

      for (let i = 0; i < v.keys.length; i++) {
        s += record
          ? `${i ? ", " : ""}${String(v.keys[i])} |-> ${show(v.values[i])}`
          : `${i ? " @@ " : ""}${show(v.keys[i])} :> ${show(v.values[i])}`;
      }

      return s + (record ? "]" : ")");
    }
  }
};

export const must = <K, V>(map: ReadonlyMap<K, V>, key: K): V => {
  const value = map.get(key);

  if (value === undefined) {
    throw new Error(`The chart lost track of ${JSON.stringify(key)}.`);
  }

  return value;
};

export const append = <K, V>(groups: Map<K, Array<V>>, key: K, item: V) => {
  const group = groups.get(key);

  if (group) {
    group.push(item);
  } else {
    groups.set(key, [item]);
  }
};

export const seqOf = (bug: Bug, index: ReadonlyMap<string, number>) => {
  const seq = [must(index, bug.start)];

  for (const p of bug.path) {
    seq.push(must(index, p.state));
  }

  return seq;
};

export const loopOf = (bug: Bug, index: ReadonlyMap<string, number>) =>
  new Set(bug.loop === undefined ? [] : seqOf(bug, index).slice(bug.loop));

export const defaultState = (vars: Vars) => {
  const entries = Object.entries(vars);

  if (entries.length === 1) {
    return show(entries[0][1]);
  }

  const parts: Array<string> = [];

  for (const [k, v] of entries) {
    parts.push(`${k}=${show(v)}`);
  }

  return parts.join(" ");
};

export const stateText = (vars: Vars) => {
  const parts: Array<string> = [];

  for (const [k, v] of Object.entries(vars)) {
    parts.push(`${k} = ${show(v)}`);
  }

  return parts.join(String.raw` /\ `);
};

export const count = (n: number) => {
  const items = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    items[i] = i;
  }

  return items;
};

export const sortBy = (items: Int32Array, keys: Array<Int32Array>) => {
  for (let k = keys.length - 1; k >= 0; k--) {
    const key = keys[k];
    let size = 0;

    for (let p = 0; p < items.length; p++) {
      if (key[items[p]] >= size) {
        size = key[items[p]] + 1;
      }
    }

    const start = new Int32Array(size + 1);

    for (let p = 0; p < items.length; p++) {
      start[key[items[p]] + 1]++;
    }

    for (let v = 0; v < size; v++) {
      start[v + 1] += start[v];
    }

    const sorted = new Int32Array(items.length);

    for (let p = 0; p < items.length; p++) {
      sorted[start[key[items[p]]]++] = items[p];
    }

    items = sorted;
  }

  return items;
};

type KeyPart = string | number | boolean | null | undefined | ReadonlyArray<KeyPart>;

export const tupleKey = (parts: ReadonlyArray<KeyPart>) => JSON.stringify(parts);

export const unkey = (k: string): Array<string> => {
  const parts = JSON.parse(k);

  if (!isJson(parts) || !isStringArray(parts)) {
    throw new Error(`The chart cannot read the key ${k}.`);
  }

  return parts;
};

export function holds(condition: Condition, others: Array<string>) {
  switch (condition.kind) {
    case "and":
      for (let j = 0; j < others.length; j++) {
        if (!condition.otherKeys[j].has(others[j])) {
          return false;
        }
      }

      return true;
    case "or":
      for (let j = 0; j < others.length; j++) {
        if (condition.otherKeys[j].has(others[j])) {
          return true;
        }
      }

      return false;
    case "tuples":
      return condition.otherTuples.has(tupleKey(others));
  }
}

export const ruleKey = (rule: Rule) => tupleKey([rule.kind, rule.name]);

export const hasRule = (rules: Array<Rule>, rule: Rule) => {
  for (const r of rules) {
    if (r.kind === rule.kind && r.name === rule.name) {
      return true;
    }
  }

  return false;
};

const ascending = (keys: Array<string>) => {
  for (let i = 1; i < keys.length; i++) {
    if (keys[i - 1] > keys[i]) {
      return false;
    }
  }

  return true;
};

const span = (lo: number, hi: number) => (hi > lo ? `${lo}..${hi}` : String(lo));

const setKey = (members: Array<Value>) => {
  const ints: Array<number> = [];
  let others: Array<string> = [];

  for (const m of members) {
    if (isNumberValue(m)) {
      ints.push(m);
    } else {
      others.push(key(m));
    }
  }

  for (let i = 1; i < ints.length; i++) {
    if (ints[i - 1] >= ints[i]) {
      ints.sort((a, b) => a - b);
      break;
    }
  }

  if (!ascending(others)) {
    others = others.sort(byText);
  }

  let s = "{";

  for (let i = 0; i < ints.length;) {
    let j = i;

    while (j + 1 < ints.length && ints[j + 1] - ints[j] <= 1) {
      j++;
    }

    s += `${s.length > 1 ? "," : ""}${span(ints[i], ints[j])}`;
    i = j + 1;
  }

  for (let i = 0; i < others.length; i++) {
    if (!i || others[i] !== others[i - 1]) {
      s += (s.length > 1 ? "," : "") + others[i];
    }
  }

  return s + "}";
};

const functionKey = ({ keys, values }: { keys: Array<Value>; values: Array<Value> }) => {
  const order: Array<number> = [];
  const keyTexts: Array<string> = [];
  let ints = 0;

  for (let i = 0; i < keys.length; i++) {
    order.push(i);
    keyTexts.push(key(keys[i]));

    if (isNumberValue(keys[i])) {
      ints++;
    }
  }

  const rank = (i: number) => {
    const item = keys[i];

    return isNumberValue(item) ? item : Infinity;
  };

  order.sort((a, b) => rank(a) - rank(b) || byText(keyTexts[a], keyTexts[b]) || a - b);
  let tuple = ints === keys.length;

  for (let i = 0; tuple && i < order.length; i++) {
    tuple = keys[order[i]] === i + 1;
  }

  let s = tuple ? "<<" : "(";

  for (let i = 0, kept = 0; i < order.length; i++) {
    const k = order[i];

    if (i && keyTexts[k] === keyTexts[order[i - 1]]) {
      continue;
    }

    const v = key(values[k]);
    s += tuple ? `${kept++ ? "," : ""}${v}` : `${kept++ ? "@@" : ""}${keyTexts[k]}:>${v}`;
  }

  return s + (tuple ? ">>" : ")");
};

const keys = new WeakMap<object, string>();

export const key = (v: Value): string => {
  if (isBooleanValue(v)) {
    return v ? "TRUE" : "FALSE";
  }

  if (isNumberValue(v)) {
    return String(v);
  }

  if (isStringValue(v)) {
    return JSON.stringify(v);
  }

  if (v.kind === "model") {
    return v.name;
  }

  let k = keys.get(v);

  if (k === undefined) {
    k =
      v.kind === "interval"
        ? `{${v.lo > v.hi ? "" : span(v.lo, v.hi)}}`
        : v.kind === "set"
          ? setKey(v.members)
          : functionKey(v);
    keys.set(v, k);
  }

  return k;
};

export const stateKey = (values: Array<Value>) => {
  let k = "";

  for (let i = 0; i < values.length; i++) {
    k += (i ? "," : "") + key(values[i]);
  }

  return k;
};

export const memo = <K, V>(make: (k: K) => V, limit = 1 << 16) => {
  const cache = new Map<K, V>();

  return (k: K) => {
    let v = cache.get(k);

    if (v === undefined) {
      if (cache.size >= limit) {
        cache.clear();
      }

      cache.set(k, (v = make(k)));
    }

    return v;
  };
};

export const valuesOf = (vars: Vars, names: Array<string>) => {
  const values: Array<Value> = [];

  for (const n of names) {
    values.push(vars[n]);
  }

  return values;
};

export const findTrace = <Id>(
  counterexample: Array<TraceState>,
  names: Array<string>,
  rule: Rule,
  find: Find<Id>,
) => {
  const trace: Array<TraceState & { id: Id | undefined; values: Array<Value> }> = [];

  for (const { action, vars } of counterexample) {
    const values = valuesOf(vars, names);
    trace.push({ action, id: find(values), values, vars });
  }

  const end = trace.length - 1;

  if (end < 0) {
    throw new Error(`TLC's trace for ${rule.name} has no states.`);
  }

  for (let i = 0; i < end; i++) {
    if (trace[i].id === undefined) {
      throw new Error(
        `TLC's trace for ${rule.name} has a state before its last that the dump does not list.`,
      );
    }
  }

  return trace;
};

export const findLoop = <Id>({ loop, seq }: Trace, names: Array<string>, find: Find<Id>) => {
  const found: Array<{ action: string; id: Id | undefined }> = [];

  for (const { action, vars } of seq) {
    found.push({ action, id: vars && find(valuesOf(vars, names)) });
  }

  return { loop, seq: found };
};

export const pastState = (
  vars: Vars,
  start: boolean,
  marked: Iterable<Rule>,
  excluded: boolean,
): PastState => {
  const breaks: Array<Rule> = [];

  for (const r of marked) {
    if (!hasRule(breaks, r)) {
      breaks.push(r);
    }
  }

  return { breaks, ends: [], excluded, past: true, start, vars };
};

export const CHECK_DEADLOCK = "CHECK_DEADLOCK";

const deadlockRule = ({ invariants, properties }: Spec): Rule => ({
  kind: "deadlock",
  name:
    invariants.includes("NoDeadlock") || properties.includes("NoDeadlock")
      ? CHECK_DEADLOCK
      : "NoDeadlock",
});

export const hasSection = ({ written }: Spec, ...keys: Array<string>) => {
  for (const s of written) {
    if (keys.includes(s.key)) {
      return true;
    }
  }

  return false;
};

export const stateRules = (spec: Spec) => {
  const rules: Array<Rule> = [];

  for (const name of spec.invariants) {
    rules.push({ kind: "invariant", name });
  }

  if (spec.deadlock) {
    rules.push(deadlockRule(spec));
  }

  return rules;
};
