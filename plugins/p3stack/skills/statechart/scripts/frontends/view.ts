import {
  isViewFunction,
  isPlainRecord,
  isViewString,
  isViewSymbol,
  type ViewRecord,
  type ViewResult,
} from "../dynamic.ts";
import {
  type CheckedView,
  checked,
  isBooleanValue,
  isNumberValue,
  isStringValue,
  list,
  type Value,
  type Vars,
} from "../ir.ts";
import type { Json } from "../json.ts";

const projected = new WeakMap<object, Json>();

export const json = (v: Value): Json => {
  if (isBooleanValue(v) || isNumberValue(v) || isStringValue(v)) {
    return v;
  }

  if (v.kind === "model") {
    return v.name;
  }

  let j = projected.get(v);

  if (j === undefined) {
    if (v.kind === "interval") {
      const members: Array<Json> = [];

      for (let k = v.lo; k <= v.hi; k++) {
        members.push(k);
      }

      j = members;
    } else if (v.kind === "set") {
      const members: Array<Json> = [];

      for (const m of v.members) {
        members.push(json(m));
      }

      j = members;
    } else {
      const fields: Array<[string, Json]> = [];

      for (let i = 0; i < v.keys.length; i++) {
        const k = json(v.keys[i]);
        fields.push([isJsonContainer(k) ? JSON.stringify(k) : String(k), json(v.values[i])]);
      }

      j = Object.fromEntries(fields);
    }

    projected.set(v, j);
  }

  return j;
};

function isJsonContainer(
  value: Json,
): value is null | ReadonlyArray<Json> | { readonly [key: string]: Json } {
  return typeof value === "object";
}

const projectedVars = new WeakMap<Vars, { [name: string]: Json }>();

const jsonVars = (vars: Vars): ViewResult => {
  let j = projectedVars.get(vars);

  if (j === undefined) {
    const fields: Array<[string, Json]> = [];

    for (const [name, v] of Object.entries(vars)) {
      fields.push([name, json(v)]);
    }

    j = Object.fromEntries(fields);
    projectedVars.set(vars, j);
  }

  return j;
};

const THEME_COLORS = ["blue", "orange", "purple", "yellow", "teal", "tan", "pink"];

const VIEW_EXPORTS = ["state", "step", "group", "colors", "title"];

type Inspect = (value: ViewResult, options: { breakLength: number }) => string;

export function checkView(view: ViewRecord, inspect: Inspect): CheckedView {
  const literal = (value: ViewResult) =>
    isViewString(value) ? JSON.stringify(value) : inspect(value, { breakLength: Infinity });

  const extra: Array<string> = [];

  for (const name of Object.keys(view)) {
    if (!VIEW_EXPORTS.includes(name)) {
      extra.push(name);
    }
  }

  if (extra.length) {
    throw new Error(
      `The view exports ${list(extra)}, which the command does not read. Export only ${list(VIEW_EXPORTS)}.`,
    );
  }

  const wrong: Array<string> = [];

  const pick = <T extends ViewResult>(
    name: string,
    kind: string,
    fits: (value: ViewResult) => value is T,
  ) => {
    const value = view[name];

    if (value === undefined || fits(value)) {
      return value;
    }

    wrong.push(`${name} must be ${kind}`);

    return undefined;
  };

  const state = pick("state", "a function", isViewFunction);
  const step = pick("step", "a function", isViewFunction);
  const group = pick("group", "a function", isViewFunction);
  const exported = pick("colors", "a plain object", isPlainRecord);
  const title = pick("title", "a string", isViewString);

  if (wrong.length) {
    throw new Error(`The view's ${list(wrong)}.`);
  }

  if (group !== undefined && exported === undefined) {
    throw new Error("The view exports group() but no colors. Give each group a color in colors.");
  }

  const colors: { [group: string]: string } = Object.create(null);
  const bad: Array<string> = [];

  for (const [name, color] of Object.entries(exported ?? {})) {
    if (isViewString(color) && THEME_COLORS.includes(color)) {
      colors[name] = color;
    } else {
      bad.push(`${JSON.stringify(name)} the color ${literal(color)}`);
    }
  }

  if (bad.length) {
    throw new Error(
      `The view's colors give ${list(bad)}. Give each group ${list(THEME_COLORS, "or")}.`,
    );
  }

  const named =
    group &&
    ((vars: Vars) => {
      const g = group(jsonVars(vars));

      if (g !== undefined && !Object.hasOwn(colors, isViewSymbol(g) ? g : String(g))) {
        throw new Error(
          `The view's group() returned ${literal(g)}, which colors does not name. Give each group a color in colors.`,
        );
      }

      return g;
    });

  return {
    [checked]: true,
    colors,
    group: named,
    state: state && ((vars: Vars) => state(jsonVars(vars))),
    step:
      step &&
      ((action: string, from: Vars, to: Vars) => step(action, jsonVars(from), jsonVars(to))),
    title,
  };
}
