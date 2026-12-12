import {
  isBoolean,
  isInteger,
  isJson,
  isJsonArray,
  isJsonObject,
  isString,
  type Json,
  type JsonObject,
} from "../../json.ts";
import {
  DECL_KINDS,
  type Decl,
  type DeclKind,
  type Event,
  type Facts,
  FORMAT_VERSION,
  type Goal,
  type GoalClosedBy,
  type GoalFinal,
  type Hyp,
  type Message,
  type Outside,
  type Place,
  type Root,
  type Script,
  type SorryUse,
  type Span,
  type Step,
} from "../ir.ts";

const KIND_SET: ReadonlySet<string> = new Set(DECL_KINDS);

function jsonField(object: JsonObject, key: string): Json | undefined {
  if (!Object.hasOwn(object, key)) {
    return undefined;
  }

  return object[key];
}

const fail = (where: string, expected: string): never => {
  throw new Error(`Invalid facts JSON at ${where}: expected ${expected}.`);
};

const obj = (value: Json | undefined, where: string): JsonObject =>
  value !== undefined && isJsonObject(value) ? value : fail(where, "an object");

const str = (value: Json | undefined, where: string): string =>
  value !== undefined && isString(value) ? value : fail(where, "a string");

const optStr = (value: Json | undefined, where: string): string | undefined =>
  value === null || value === undefined ? undefined : str(value, where);

const bool = (value: Json | undefined, where: string): boolean =>
  value !== undefined && isBoolean(value) ? value : fail(where, "a boolean");

const int = (value: Json | undefined, where: string): number =>
  value !== undefined && isInteger(value) ? value : fail(where, "an integer");

const optInt = (value: Json | undefined, where: string): number | undefined =>
  value === null || value === undefined ? undefined : int(value, where);

const arr = (value: Json | undefined, where: string): ReadonlyArray<Json> =>
  value !== undefined && isJsonArray(value) ? value : fail(where, "an array");

const strArr = (value: Json | undefined, where: string): Array<string> =>
  arr(value, where).map((item, i) => str(item, `${where}[${i}]`));

const intArr = (value: Json | undefined, where: string): Array<number> =>
  arr(value, where).map((item, i) => int(item, `${where}[${i}]`));

const declKind = (value: Json | undefined, where: string): DeclKind => {
  const s = str(value, where);

  if (!KIND_SET.has(s)) {
    fail(where, `one of ${DECL_KINDS.join(", ")}`);
  }

  switch (s) {
    case "theorem":
    case "axiom":
    case "def":
    case "opaque":
    case "inductive":
    case "constructor":
    case "recursor":
    case "quot":
      return s;
    default:
      return fail(where, `one of ${DECL_KINDS.join(", ")}`);
  }
};

const place = (value: Json | undefined, where: string): Place => {
  const o = obj(value, where);

  return {
    column: int(o.column, `${where}.column`),
    line: int(o.line, `${where}.line`),
  };
};

const optPlace = (value: Json | undefined, where: string): Place | undefined =>
  value === null || value === undefined ? undefined : place(value, where);

const span = (value: Json | undefined, where: string): Span => {
  const o = obj(value, where);

  return {
    column: int(o.column, `${where}.column`),
    endColumn: int(o.endColumn, `${where}.endColumn`),
    endLine: int(o.endLine, `${where}.endLine`),
    line: int(o.line, `${where}.line`),
  };
};

const sorryUse = (value: Json | undefined, where: string): SorryUse => {
  const o = obj(value, where);
  const owner = optStr(o.in, `${where}.in`);

  const use: SorryUse = {
    at: optPlace(o.at, `${where}.at`),
    synthetic: bool(o.synthetic, `${where}.synthetic`),
  };

  if (owner !== undefined) {
    return { ...use, in: owner };
  }

  return use;
};

const decl = (value: Json | undefined, where: string): Decl => {
  const o = obj(value, where);

  return {
    doc: optStr(o.doc, `${where}.doc`),
    group: strArr(o.group, `${where}.group`),
    isUserDef: bool(o.isUserDef, `${where}.isUserDef`),
    kind: declKind(o.kind, `${where}.kind`),
    line: optInt(o.line, `${where}.line`),
    module: str(o.module, `${where}.module`),
    name: str(o.name, `${where}.name`),
    sorries: arr(o.sorries, `${where}.sorries`).map((item, i) =>
      sorryUse(item, `${where}.sorries[${i}]`),
    ),
    statement: str(o.statement, `${where}.statement`),
    userName: str(o.userName, `${where}.userName`),
    uses: strArr(o.uses, `${where}.uses`),
    visible: bool(o.visible, `${where}.visible`),
  };
};

const outside = (value: Json | undefined, where: string): Outside => {
  const o = obj(value, where);

  return {
    axioms: strArr(o.axioms, `${where}.axioms`),
    home: str(o.home, `${where}.home`),
    kind: declKind(o.kind, `${where}.kind`),
    name: str(o.name, `${where}.name`),
  };
};

const hyp = (value: Json | undefined, where: string): Hyp => {
  const o = obj(value, where);

  return {
    name: str(o.name, `${where}.name`),
    type: str(o.type, `${where}.type`),
    value: optStr(o.value, `${where}.value`),
  };
};

const goalFinal = (value: Json | undefined, where: string): GoalFinal => {
  const s = str(value, where);

  if (s === "assigned" || s === "open" || s === "gone") {
    return s;
  }

  return fail(where, "assigned, open, or gone");
};

const goalClosedBy = (value: Json | undefined, where: string): GoalClosedBy => {
  if (value === null || value === undefined) {
    return undefined;
  }

  const s = str(value, where);

  if (s === "proof" || s === "sorry" || s === "error") {
    return s;
  }

  return fail(where, "proof, sorry, error, or null");
};

const goal = (value: Json | undefined, where: string): Goal => {
  const o = obj(value, where);

  return {
    closedBy: goalClosedBy(o.closedBy, `${where}.closedBy`),
    final: goalFinal(o.final, `${where}.final`),
    hyps: intArr(o.hyps, `${where}.hyps`),
    id: int(o.id, `${where}.id`),
    tag: optStr(o.tag, `${where}.tag`),
    target: str(o.target, `${where}.target`),
  };
};

const step = (value: Json | undefined, where: string): Step => {
  const o = obj(value, where);

  return {
    id: int(o.id, `${where}.id`),
    kind: str(o.kind, `${where}.kind`),
    names: strArr(o.names, `${where}.names`),
    span: span(o.span, `${where}.span`),
    text: str(o.text, `${where}.text`),
  };
};

const reachEntry = (value: Json | undefined, where: string): [number, Array<number>] => {
  const pair = arr(value, where);

  if (pair.length !== 2) {
    fail(where, "a [goalId, goalId[]] pair");
  }

  return [int(pair[0], `${where}[0]`), intArr(pair[1], `${where}[1]`)];
};

const event = (value: Json | undefined, where: string): Event => {
  const o = obj(value, where);

  return {
    after: intArr(o.after, `${where}.after`),
    assigned: intArr(o.assigned, `${where}.assigned`),
    before: intArr(o.before, `${where}.before`),
    children: arr(o.children, `${where}.children`).map((item, i) =>
      event(item, `${where}.children[${i}]`),
    ),
    declared: intArr(o.declared, `${where}.declared`),
    reach: arr(o.reach, `${where}.reach`).map((item, i) =>
      reachEntry(item, `${where}.reach[${i}]`),
    ),
    step: int(o.step, `${where}.step`),
  };
};

const root = (value: Json | undefined, where: string): Root => {
  const o = obj(value, where);
  const w = str(o.where, `${where}.where`);

  if (w === "body" || w === "term" || w === "termination") {
    return {
      goal: int(o.goal, `${where}.goal`),
      where: w,
    };
  }

  return fail(`${where}.where`, "body, term, or termination");
};

const script = (value: Json | undefined, where: string): Script => {
  const o = obj(value, where);

  const partialValue = jsonField(o, "partial");

  const partial =
    partialValue === undefined || partialValue === null
      ? false
      : bool(partialValue, `${where}.partial`);

  return {
    bodyText: str(o.bodyText, `${where}.bodyText`),
    events: arr(o.events, `${where}.events`).map((item, i) => event(item, `${where}.events[${i}]`)),
    goals: arr(o.goals, `${where}.goals`).map((item, i) => goal(item, `${where}.goals[${i}]`)),
    hyps: arr(o.hyps, `${where}.hyps`).map((item, i) => hyp(item, `${where}.hyps[${i}]`)),
    partial,
    roots: arr(o.roots, `${where}.roots`).map((item, i) => root(item, `${where}.roots[${i}]`)),
    steps: arr(o.steps, `${where}.steps`).map((item, i) => step(item, `${where}.steps[${i}]`)),
  };
};

const message = (value: Json | undefined, where: string): Message => {
  const o = obj(value, where);
  const sev = str(o.severity, `${where}.severity`);

  if (sev === "error" || sev === "warning") {
    return {
      at: place(o.at, `${where}.at`),
      severity: sev,
      text: str(o.text, `${where}.text`),
    };
  }

  return fail(`${where}.severity`, "error or warning");
};

export function readFacts(raw: Json): Facts {
  const o = obj(raw, "root");

  if (o.format !== FORMAT_VERSION) {
    fail("format", `${FORMAT_VERSION}`);
  }

  return {
    axioms: strArr(o.axioms, "axioms"),
    decls: arr(o.decls, "decls").map((item, i) => decl(item, `decls[${i}]`)),
    file: str(o.file, "file"),
    format: FORMAT_VERSION,
    lean: str(o.lean, "lean"),
    messages: arr(o.messages, "messages").map((item, i) => message(item, `messages[${i}]`)),
    module: str(o.module, "module"),
    outside: arr(o.outside, "outside").map((item, i) => outside(item, `outside[${i}]`)),
    package: optStr(o.package, "package"),
    script: (() => {
      const scriptValue = jsonField(o, "script");

      return scriptValue === undefined || scriptValue === null
        ? undefined
        : script(scriptValue, "script");
    })(),
    target: str(o.target, "target"),
    targetSpan: span(o.targetSpan, "targetSpan"),
  };
}

export function parseFacts(text: string): Facts {
  let parsed: Json;

  try {
    const value = JSON.parse(text);

    if (!isJson(value)) {
      throw new Error("facts JSON was not JSON.");
    }

    parsed = value;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    throw new Error(`Cannot parse facts JSON: ${message}`, { cause: error });
  }

  return readFacts(parsed);
}
