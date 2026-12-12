import { Buffer } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";
import { isViewResult, viewRecord } from "./dynamic.ts";
import { checkView } from "./frontends/view.ts";
import { checkLeanView } from "./lean/frontends/view.ts";
import { compileLean } from "./lean/pipeline.ts";
import { extractFacts } from "./lean/run.ts";
import { compile } from "./pipeline.ts";
import { check, messageOf } from "./run.ts";

function isTextChunk(part: string | Uint8Array): part is string {
  return typeof part === "string";
}

const [mode, stage, ...rest] = process.argv.slice(2);

try {
  const draft = path.join(stage, "draft");
  let exit: number;

  if (mode === "lean") {
    const [leanFile, theorem, tacticsFlag, viewFile] = rest;

    const loadedLean = viewFile ? await import(pathToFileURL(path.resolve(viewFile)).href) : {};

    if (!isViewResult(loadedLean)) {
      throw new Error("The view module must be an object.");
    }

    const view = checkLeanView(viewRecord(loadedLean), inspect);

    const facts = await extractFacts({ file: leanFile, theorem });
    const compiled = compileLean(facts, { tactics: tacticsFlag === "1", view });
    exit = compiled.exit;
    fs.mkdirSync(draft);

    for (const [name, content] of compiled.files) {
      const fd = fs.openSync(path.join(draft, name), "wx");

      try {
        fs.writeSync(fd, Buffer.from(content));
        fs.writeSync(fd, "\n");
      } finally {
        fs.closeSync(fd);
      }
    }
  } else {
    const [specFile, configFile, viewFile] = rest;

    const loaded = viewFile ? await import(pathToFileURL(path.resolve(viewFile)).href) : {};

    if (!isViewResult(loaded)) {
      throw new Error("The view module must be an object.");
    }

    const view = checkView(viewRecord(loaded), inspect);

    const compiled = compile(await check(specFile, configFile), view);
    exit = compiled.exit;
    fs.mkdirSync(draft);

    for (const [name, parts] of compiled.files) {
      const fd = fs.openSync(path.join(draft, name), "wx");

      try {
        for (const part of parts) {
          fs.writeSync(fd, isTextChunk(part) ? Buffer.from(part) : part);
        }

        fs.writeSync(fd, "\n");
      } finally {
        fs.closeSync(fd);
      }
    }
  }

  fs.renameSync(draft, path.join(stage, "done"));
  process.exit(exit);
} catch (error) {
  process.stderr.write(`${messageOf(error)}\n`);
  process.exit(2);
}
