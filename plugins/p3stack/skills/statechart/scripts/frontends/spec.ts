import type { Config, ConfigSection, Spec } from "../ir.ts";
import { NAME } from "./config.ts";

export type Checks = Pick<Spec, "invariants" | "properties" | "deadlock" | "written">;

export function readChecks({ config, configFile }: { config: Config; configFile: string }): Checks {
  const refuse = (words: string) => new Error(`TLC refuses the config ${configFile}. ${words}`);

  if (config.spec && (config.init || config.next)) {
    throw refuse("The configuration file cannot specify both INIT/NEXT and SPECIFICATION fields.");
  }

  if (!config.spec && !config.init) {
    throw refuse("The configuration file did not specify the initial state predicate.");
  }

  const written: Array<ConfigSection> = [];

  for (const s of config.sections) {
    if (!["INVARIANT", "PROPERTY", "CHECK_DEADLOCK"].includes(s.key)) {
      written.push(s);
    }
  }

  return {
    deadlock: config.checkDeadlock !== false,
    invariants: config.invariants,
    properties: config.properties,
    written,
  };
}

type XmlNode = { children: Array<XmlNode>; tag: string; text: string };

const ENTITIES = { amp: "&", apos: "'", gt: ">", lt: "<", quot: '"' };

function entityOf(name: string): string | undefined {
  switch (name) {
    case "amp":
      return ENTITIES.amp;
    case "apos":
      return ENTITIES.apos;
    case "gt":
      return ENTITIES.gt;
    case "lt":
      return ENTITIES.lt;
    case "quot":
      return ENTITIES.quot;
    default:
      return undefined;
  }
}

function capture(match: RegExpMatchArray, index: number): string | undefined {
  return match[index];
}

const decode = (text: string) =>
  text.replaceAll(/&(#x?)?(\w+);/g, (_, number: string | undefined, name: string) => {
    if (number) {
      return String.fromCodePoint(Number.parseInt(name, number === "#x" ? 16 : 10));
    }

    return entityOf(name) ?? "undefined";
  });

function parseXml(xml: string) {
  const document: XmlNode = { children: [], tag: "", text: "" };
  const open = [document];

  for (const match of xml.matchAll(/<(\/?)([^\s/>?!]+)[^>]*?(\/?)>|<[?!][^>]*>|([^<]+)/g)) {
    const close = capture(match, 1);
    const tag = capture(match, 2);
    const empty = capture(match, 3);
    const text = capture(match, 4);
    const parent = open.at(-1);

    if (parent === undefined) {
      throw new Error("XML closed a tag that was not open.");
    }

    if (text !== undefined) {
      parent.text += decode(text);
    } else if (close) {
      open.pop();
    } else if (tag) {
      const node: XmlNode = { children: [], tag, text: "" };
      parent.children.push(node);

      if (!empty) {
        open.push(node);
      }
    }
  }

  return document;
}

const child = (node: XmlNode | undefined, tag: string) => node?.children.find((c) => c.tag === tag);

const textOf = (node: XmlNode | undefined, tag: string) => child(node, tag)?.text ?? "";

export type Sany = {
  definitions: Map<string, XmlNode>;
  variables: Array<string>;
};

const VARIABLE_KIND = "3";

export function readSany(xml: string): Sany {
  const modules = child(parseXml(xml), "modules");
  const symbols = new Map<string, XmlNode>();

  for (const entry of child(modules, "context")?.children ?? []) {
    symbols.set(textOf(entry, "UID"), entry.children[1]);
  }

  const root = textOf(modules, "RootModule");
  let module: XmlNode | undefined;

  for (const node of symbols.values()) {
    if (node.tag === "ModuleNode" && textOf(node, "uniquename") === root) {
      module = node;
    }
  }

  const definitions = new Map<string, XmlNode>();
  const variables: Array<{ name: string; uid: number }> = [];

  for (const ref of module?.children ?? []) {
    if (ref.tag !== "OpDeclNodeRef" && ref.tag !== "UserDefinedOpKindRef") {
      continue;
    }

    const uid = textOf(ref, "UID");
    const node = symbols.get(uid);

    if (!node) {
      continue;
    }

    const name = textOf(node, "uniquename");
    definitions.set(name, node);

    if (node.tag === "OpDeclNode" && textOf(node, "kind") === VARIABLE_KIND) {
      variables.push({ name, uid: Number(uid) });
    }
  }

  variables.sort((a, b) => a.uid - b.uid);

  return { definitions, variables: variables.map((v) => v.name) };
}

export function readSpec({
  checks,
  module,
  sany,
}: {
  checks: Checks;
  module: string;
  sany: Sany;
}): Spec {
  return { module, variables: sany.variables, ...checks };
}

const STATE_LEVEL = 1;

export function initialOnlyProperties({ definitions }: Sany, { properties, written }: Spec) {
  const replaced = new Map<string, string>();

  for (const s of written) {
    if (s.key === "CONSTANT") {
      for (let i = 1; i + 1 < s.tokens.length; i++) {
        if (s.tokens[i] === "<-" && NAME.test(s.tokens[i + 1])) {
          replaced.set(s.tokens[i - 1], s.tokens[i + 1]);
        }
      }
    }
  }

  const names = new Set<string>();

  for (const name of properties) {
    const definition = definitions.get(replaced.get(name) ?? name);

    if (definition && Number(textOf(definition, "level")) <= STATE_LEVEL) {
      names.add(name);
    }
  }

  return names;
}
