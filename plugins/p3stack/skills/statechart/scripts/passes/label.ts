import { isViewRecord, isViewString, type ViewResult } from "../dynamic.ts";
import {
  type Answers,
  type Bug,
  type Graph,
  type Hidden,
  key,
  type Labels,
  list,
  loopOf,
  must,
  type RegionPaths,
  type Rule,
  sortBy,
  stateText,
  type Step,
  type Story,
  tupleKey,
  type Vars,
  type View,
  type Walk,
} from "../ir.ts";

const isLabel = (label: ViewResult): label is string =>
  isViewString(label) && label !== "" && !/\bundefined\b|\bNaN\b|\[object Object\]/.test(label);

const regionPathsOf = (returned: ViewResult, vars: Vars): RegionPaths => {
  function fail(): never {
    throw new Error(
      `The view's state() returned ${JSON.stringify(returned)} for the state ${stateText(vars)}. Return a string, an array of strings, or an object of those.`,
    );
  }

  const path = (entry: ViewResult) => {
    const labels: Array<string> = [];
    const entries: ReadonlyArray<ViewResult> = Array.isArray(entry) ? entry : [entry];

    for (const label of entries) {
      if (!isLabel(label)) {
        fail();
      }

      labels.push(label);
    }

    if (!labels.length) {
      fail();
    }

    return labels;
  };

  const regions: Array<[string, ViewResult]> = isViewRecord(returned)
    ? Object.entries(returned)
    : [["", returned]];

  const pairs: Array<[string, Array<string>]> = [];

  for (const [k, v] of regions) {
    pairs.push([k, path(v)]);
  }

  return pairs.length ? Object.fromEntries(pairs) : fail();
};

const stepOf = (view: View) => (action: string, from: Vars, to: Vars) => {
  const label = (view.step ?? ((a: string) => a))(action, from, to);

  if (label === null || isLabel(label)) {
    return label;
  }

  throw new Error(`The view's step() returned ${JSON.stringify(label)} for the step ${action}.`);
};

function unlabeled(
  action: string,
  before: Vars,
  after: Vars,
  bug: { loop?: number; rule: Rule },
): never {
  const changed: Array<string> = [];

  for (const k of Object.keys(after)) {
    if (key(before[k]) !== key(after[k])) {
      changed.push(k);
    }
  }

  throw new Error(
    `The view's step() returned null for the step ${action} that changes ${changed.join(", ") || "nothing"}. It is on the path to the ${bug.rule.name} bug${bug.loop === undefined ? "" : " or leaves its loop"}, so label it.`,
  );
}

export function ask(graph: Graph, { from, nameOf, states: tla, to }: Walk, view: View): Answers {
  const n = nameOf.length;
  const m = from.length;
  const state = view.state;
  const regionPaths = new Array<RegionPaths>(n);

  for (let i = 0; i < n; i++) {
    regionPaths[i] = regionPathsOf(state ? state(tla[i].vars) : nameOf[i], tla[i].vars);
  }

  const names = Object.keys(regionPaths[0] ?? { "": [] });
  const regionsKey = tupleKey(names);

  for (let i = 0; i < n; i++) {
    if (tupleKey(Object.keys(regionPaths[i])) !== regionsKey) {
      throw new Error(
        `The view's state() returned the regions ${names.join(", ")} for one state and ${Object.keys(regionPaths[i]).join(", ")} for the state ${stateText(tla[i].vars)}. Return the same regions for every state.`,
      );
    }
  }

  const step = stepOf(view);
  const labels = new Array<string | Hidden>(m);

  for (let j = 0; j < m; j++) {
    labels[j] = step(graph.steps[j].action, tla[from[j]].vars, tla[to[j]].vars);
  }

  const groups = new Array<ViewResult>(n);
  const asked = new Uint8Array(n);

  const group = (i: number) => {
    if (view.group && !asked[i]) {
      groups[i] = view.group(tla[i].vars);
      asked[i] = 1;
    }

    return groups[i];
  };

  return { group, labels, names, regionPaths };
}

export function asParents(
  { states: tla }: Walk,
  { group, labels, names, regionPaths }: Answers,
): Answers {
  const parents = new Array<RegionPaths>(regionPaths.length);

  for (let i = 0; i < regionPaths.length; i++) {
    const path: Array<string> = [];

    for (const n of names) {
      for (const p of regionPaths[i][n]) {
        path.push(`${n} ${p}`);
      }
    }

    parents[i] = regionPathsOf(path, tla[i].vars);
  }

  return { group, labels, names: [""], regionPaths: parents };
}

export function labelGraph(
  graph: Graph,
  { action, from, index, to }: Walk,
  answers: Answers,
  rank: Int32Array,
  found: Array<Bug>,
): Labels {
  const { labels: stepLabels, names, regionPaths } = answers;
  const n = regionPaths.length;
  const m = stepLabels.length;
  const onPath = new Set<Step>();

  for (const b of found) {
    for (const p of b.path) {
      onPath.add(p.step);
    }
  }

  const pathStepIndex = new Map<Step, number>();

  if (onPath.size) {
    for (let j = 0; j < m; j++) {
      if (onPath.has(graph.steps[j])) {
        pathStepIndex.set(graph.steps[j], j);
      }
    }
  }

  const R = names.length;
  const keys: Array<Array<string>> = [];
  const kinds: Array<Int32Array> = [];
  const sizes: Array<number> = [];

  for (const name of names) {
    const key = new Array<string>(n);
    const kind = new Int32Array(n);
    const tops = new Map<string, number>();
    const nested = new Map<string, number>();
    const keyOf: Array<string> = [];

    for (let i = 0; i < n; i++) {
      const path = regionPaths[i][name];
      const top = path.length === 1;
      const seen = top ? tops : nested;
      const k = top ? path[0] : tupleKey(path);
      let c = seen.get(k);

      if (c === undefined) {
        seen.set(k, (c = keyOf.length));
        keyOf.push(top ? tupleKey(path) : k);
      }

      key[i] = keyOf[c];
      kind[i] = c;
    }

    keys.push(key);
    kinds.push(kind);
    sizes.push(keyOf.length);
  }

  for (const b of found) {
    let t: Step | undefined;

    for (const p of b.path) {
      if (stepLabels[must(pathStepIndex, p.step)] === null) {
        t = p.step;
        break;
      }
    }

    if (!t) {
      const inLoop = loopOf(b, index);

      if (inLoop.size) {
        for (let j = 0; j < m; j++) {
          if (inLoop.has(from[j]) && !inLoop.has(to[j]) && stepLabels[j] === null) {
            t = graph.steps[j];
            break;
          }
        }
      }
    }

    if (t) {
      unlabeled(t.action, must(graph.states, t.from).vars, must(graph.states, t.to).vars, b);
    }
  }

  const drawn: Array<number> = [];
  const drawnLabels = new Array<string>(m);

  for (let j = 0; j < m; j++) {
    const label = stepLabels[j];

    if (label === null) {
      continue;
    }

    drawn.push(j);
    drawnLabels[j] = label;
  }

  const fromRank = new Int32Array(m);
  const toRank = new Int32Array(m);

  for (let j = 0; j < m; j++) {
    fromRank[j] = rank[from[j]];
    toRank[j] = rank[to[j]];
  }

  const sorted = sortBy(Int32Array.from(drawn), [fromRank, toRank, action]);
  const pathSteps = new Uint8Array(m);

  for (const j of pathStepIndex.values()) {
    pathSteps[j] = 1;
  }

  const byLabel = new Map<string, { changed: Uint8Array; sets: Set<string> }>();

  if (R > 1) {
    for (const j of sorted) {
      let entry = byLabel.get(drawnLabels[j]);

      if (!entry) {
        byLabel.set(drawnLabels[j], (entry = { changed: new Uint8Array(R), sets: new Set() }));
      }

      const changed: Array<string> = [];

      for (let r = 0; r < R; r++) {
        if (kinds[r][from[j]] !== kinds[r][to[j]]) {
          changed.push(names[r]);
          entry.changed[r] = 1;
        }
      }

      if (changed.length > 1) {
        entry.sets.add(list(changed));
      }
    }
  }

  const together = new Set<string>();

  for (const [text, { sets }] of byLabel) {
    if (sets.size) {
      together.add(text);
    }
  }

  const notes: Array<string> = [];

  for (const [text, entry] of byLabel) {
    const changed: Array<string> = [];

    for (let r = 0; r < R; r++) {
      if (entry.changed[r]) {
        changed.push(names[r]);
      }
    }

    if (changed.length < 2) {
      continue;
    }

    if (!together.has(text)) {
      notes.push(`The step ${text} changes only one of ${list(changed)} at a time.`);
      continue;
    }

    const sets = [...entry.sets];
    notes.push(
      `The step ${text} changes ${sets.length > 1 ? `${sets.join(", or ")},` : sets[0]} at the same time.`,
    );
  }

  return {
    ...answers,
    drawnLabels,
    keys,
    kinds,
    notes,
    pathStepIndex,
    pathSteps,
    sizes,
    sorted,
    together,
  };
}

type Told<Id> = {
  loop?: number;
  path: Array<{ action: string; state: Id }>;
  rule: Rule;
  start: Id;
};

function tell<Id, B extends Told<Id>>(
  states: ReadonlyMap<Id, { vars: Vars }>,
  found: Array<B>,
  regionPathsAt: (id: Id) => RegionPaths,
  labelAt: (bug: B, k: number, from: Id) => string | Hidden,
) {
  const vars = (id: Id) => must(states, id).vars;
  const stories = new Map<B, Story>();

  for (const bug of found) {
    const story: Story = [{ state: regionPathsAt(bug.start) }];
    let from: Id = bug.start;

    for (const [k, p] of bug.path.entries()) {
      const step = labelAt(bug, k, from);

      if (step === null) {
        unlabeled(p.action, vars(from), vars(p.state), bug);
      }

      story.push({ state: regionPathsAt(p.state), step });
      from = p.state;
    }

    stories.set(bug, story);
  }

  return stories;
}

export const storiesOf = (
  graph: Graph,
  found: Array<Bug>,
  { index }: Walk,
  { drawnLabels, pathStepIndex, regionPaths }: Labels,
) =>
  tell(
    graph.states,
    found,
    (id) => regionPaths[must(index, id)],
    (bug, k) => drawnLabels[must(pathStepIndex, bug.path[k].step)],
  );
