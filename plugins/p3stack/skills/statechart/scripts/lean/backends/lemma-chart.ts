import {
  type BudgetedLemmas,
  byText,
  type CheckedLeanView,
  clipLine,
  type Doubt,
  type DoubtKind,
  edgeKey,
  type Facts,
  type Flow,
  type FlowEdge,
  type FlowNode,
  type FlowOutline,
  isSyntheticNativeAx,
  LINE_WIDTH,
  shortName,
  summarizeDoc,
  type Trust,
} from "../ir.ts";

function displayNames(
  target: string,
  names: ReadonlyArray<string>,
  userNames: ReadonlyMap<string, string>,
): Map<string, string> {
  const targetUser = userNames.get(target) ?? target;
  const dot = targetUser.indexOf(".");
  const prefix = dot === -1 ? "" : targetUser.slice(0, dot + 1);
  const counts = new Map<string, number>();
  const stripped = new Map<string, string>();

  for (const name of names) {
    const u = userNames.get(name) ?? name;
    const s = prefix && u.startsWith(prefix) ? u.slice(prefix.length) : u;
    stripped.set(name, s);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }

  const out = new Map<string, string>();

  for (const name of names) {
    const s = stripped.get(name) ?? name;
    out.set(name, (counts.get(s) ?? 0) > 1 ? (userNames.get(name) ?? name) : s);
  }

  return out;
}

function doubtSummary(doubts: ReadonlyArray<Doubt>, ownerUserName: string): string | undefined {
  const tags: Array<string> = [];

  if (doubts.some((d) => d.kind === "error")) {
    tags.push("Failing step");
  }

  const sorryDoubts = doubts.filter(
    (d): d is Extract<Doubt, { kind: "sorry" | "error" }> => d.kind === "sorry",
  );

  if (sorryDoubts.length > 0) {
    const otherOwners = [
      ...new Set(sorryDoubts.flatMap((doubt) => (doubt.in !== ownerUserName ? [doubt.in] : []))),
    ].sort(byText);

    if (otherOwners.length > 0 && sorryDoubts.every((d) => d.in !== ownerUserName)) {
      tags.push(clipLine(`Unproven gap (sorry in ${otherOwners.join(", ")})`, LINE_WIDTH));
    } else {
      tags.push("Unproven gap (sorry)");
    }
  }

  if (doubts.some((d) => d.kind === "native")) {
    tags.push("Unchecked native code");
  }

  if (doubts.some((d) => d.kind === "axiom")) {
    tags.push("Custom axiom");
  }

  return tags.length > 0 ? tags.join(", ") : undefined;
}

function doubtPathLegendLabel(kinds: ReadonlySet<DoubtKind>): string {
  const parts: Array<string> = [];

  if (kinds.has("sorry")) {
    parts.push("unproven gap");
  }

  if (kinds.has("error")) {
    parts.push("failing step");
  }

  if (kinds.has("axiom")) {
    parts.push("custom axiom");
  }

  if (kinds.has("native")) {
    parts.push("native_decide");
  }

  if (parts.length === 0) {
    return "Depends on unproven gap";
  }

  return `Depends on ${parts.join(" / ")}`;
}

export function buildLemmaChart(input: {
  budgeted: BudgetedLemmas;
  facts: Facts;
  hiddenByView?: number;
  trust: Trust;
  view?: CheckedLeanView;
  viewGroups?: ReadonlyMap<string, string | null>;
  viewLabels?: ReadonlyMap<string, string>;
}): Flow {
  const { budgeted, facts, hiddenByView = 0, trust, view, viewGroups, viewLabels } = input;
  const { graph, hidden, kept } = budgeted;

  const ordered = [graph.target, ...[...kept].filter((n) => n !== graph.target).sort(byText)];
  const userNames = new Map<string, string>();

  for (const name of ordered) {
    const lemma = graph.lemmas.get(name);

    if (lemma) {
      userNames.set(name, lemma.decl.userName);
    }
  }

  const shortLabels = displayNames(graph.target, ordered, userNames);

  const doubtEdges = new Set<string>();

  for (const entry of trust.paths) {
    for (let i = 0; i + 1 < entry.path.length; i++) {
      doubtEdges.add(edgeKey({ from: entry.path[i], to: entry.path[i + 1] }));
    }
  }

  const ids = new Map<string, string>();
  let nextId = 0;

  for (const name of ordered) {
    ids.set(name, `n${nextId++}`);
  }

  const nodes: Array<FlowNode> = [];
  const edges: Array<FlowEdge> = [];
  const usedClasses = new Set<string>();
  const doubtPathKinds = new Set<DoubtKind>();

  for (const name of ordered) {
    const lemma = graph.lemmas.get(name);

    if (!lemma) {
      continue;
    }

    const id = ids.get(name)!;
    const ownDoubts = trust.own.get(name) ?? [];
    const belowDoubts = trust.below.get(name) ?? [];
    const customLabel = viewLabels?.get(name);
    const shortDisplay = shortLabels.get(name) ?? shortName(lemma.decl.userName);
    const lines: Array<string> = [];

    if (customLabel !== undefined) {
      lines.push(clipLine(customLabel, 120));
    } else if (isSyntheticNativeAx(lemma.decl.name)) {
      lines.push("native_decide check");
    } else if (lemma.decl.doc) {
      lines.push(summarizeDoc(lemma.decl.doc, LINE_WIDTH), clipLine(shortDisplay, LINE_WIDTH));
    } else {
      lines.push(clipLine(shortDisplay, LINE_WIDTH));
    }

    const badge = doubtSummary(ownDoubts, lemma.decl.userName);

    if (badge) {
      lines.push(badge);
    }

    const classes: Array<string> = [];

    if (name === graph.target) {
      classes.push("target");
    }

    if (ownDoubts.some((d) => d.kind === "error")) {
      classes.push("error");
    } else if (ownDoubts.some((d) => d.kind === "sorry")) {
      classes.push("sorry");
    } else if (ownDoubts.some((d) => d.kind === "native")) {
      classes.push("native");
    } else if (ownDoubts.some((d) => d.kind === "axiom")) {
      classes.push("axiom");
    } else if (belowDoubts.length > 0 && name !== graph.target) {
      classes.push("doubtPath");

      for (const d of belowDoubts) {
        doubtPathKinds.add(d.kind);
      }
    }

    for (const cls of classes) {
      usedClasses.add(cls);
    }

    const outline: FlowOutline =
      name === graph.target
        ? "round"
        : ownDoubts.length > 0 || lemma.decl.kind === "axiom"
          ? "hexagon"
          : "box";

    nodes.push({ classes, id, lines, outline });

    for (const edge of lemma.to) {
      if (!kept.has(edge.name)) {
        continue;
      }

      const toId = ids.get(edge.name)!;
      const thick = doubtEdges.has(edgeKey({ from: name, to: edge.name }));
      const dotted = edge.through === "definition";
      edges.push({
        dotted,
        from: id,
        label: dotted ? "via def" : undefined,
        thick,
        to: toId,
      });
    }

    const cutCount = hidden.get(name) ?? 0;

    if (cutCount > 0) {
      const stubId = `n${nextId++}`;
      usedClasses.add("stub");
      nodes.push({
        classes: ["stub"],
        id: stubId,
        lines: [`+${cutCount} ${cutCount === 1 ? "lemma" : "lemmas"}`],
        outline: "stub",
      });
      edges.push({ dotted: true, from: id, label: undefined, thick: false, to: stubId });
    }
  }

  const groups: Array<{ nodes: Array<string>; title: string }> = [];
  const assignedToGroup = new Set<string>();
  const hasCustomGroups = viewGroups !== undefined && viewGroups.size > 0;

  if (hasCustomGroups) {
    const byCustom = new Map<string, Array<string>>();

    for (const name of ordered) {
      const custom = viewGroups.get(name);

      if (custom === undefined) {
        continue;
      }

      assignedToGroup.add(name);

      if (custom === null) {
        continue;
      }

      const list = byCustom.get(custom);

      if (list) {
        list.push(ids.get(name)!);
      } else {
        byCustom.set(custom, [ids.get(name)!]);
      }
    }

    for (const [title, members] of byCustom) {
      if (members.length > 0) {
        groups.push({ nodes: members, title });
      }
    }
  }

  const mutualSeen = new Set<string>();

  for (const name of ordered) {
    if (assignedToGroup.has(name)) {
      continue;
    }

    const lemma = graph.lemmas.get(name);

    if (!lemma || lemma.decl.group.length <= 1) {
      continue;
    }

    const key = [...lemma.decl.group].sort(byText).join("\0");

    if (mutualSeen.has(key)) {
      continue;
    }

    mutualSeen.add(key);

    const members = lemma.decl.group
      .filter((m) => kept.has(m) && !assignedToGroup.has(m))
      .map((m) => ids.get(m)!);

    if (members.length > 1) {
      for (const m of lemma.decl.group) {
        if (kept.has(m)) {
          assignedToGroup.add(m);
        }
      }

      groups.push({ nodes: members, title: "Mutual definitions" });
    }
  }

  if (!hasCustomGroups) {
    const byModule = new Map<string, Array<string>>();

    for (const name of ordered) {
      if (assignedToGroup.has(name)) {
        continue;
      }

      const lemma = graph.lemmas.get(name);

      if (!lemma) {
        continue;
      }

      const list = byModule.get(lemma.decl.module);

      if (list) {
        list.push(ids.get(name)!);
      } else {
        byModule.set(lemma.decl.module, [ids.get(name)!]);
      }
    }

    if (byModule.size > 1) {
      for (const mod of [...byModule.keys()].sort(byText)) {
        const members = byModule.get(mod)!;

        if (members.length > 0) {
          groups.push({ nodes: members, title: mod });
        }
      }
    }
  }

  const legendSpecs: Array<[string, string]> = [
    ["Theorem", "target"],
    ["Unproven gap (sorry)", "sorry"],
    ["Failing step", "error"],
    ["Unchecked native code", "native"],
    ["Custom axiom", "axiom"],
    [doubtPathLegendLabel(doubtPathKinds), "doubtPath"],
    ["Hidden details", "stub"],
  ];

  const legend = legendSpecs.flatMap(([text, cls]) =>
    usedClasses.has(cls) ? [{ cls, text }] : [],
  );

  if (edges.length > 0) {
    legend.push({ cls: "note", text: "Arrows mean uses" });
  }

  if (hiddenByView > 0) {
    legend.push({
      cls: "note",
      text: `View hides ${hiddenByView} supporting ${hiddenByView === 1 ? "lemma" : "lemmas"}`,
    });
  }

  const defaultTitle = `${shortName(facts.target)} - lemmas`;

  return {
    edges,
    groups,
    legend,
    nodes,
    title: view?.title?.lemmas ?? defaultTitle,
  };
}
