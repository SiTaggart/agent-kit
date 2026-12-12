function isString(value) {
  return Object.prototype.toString.call(value) === "[object String]";
}

function toggle(hdr) {
  const b = hdr.nextElementSibling,
    c = hdr.querySelector(".chev");

  b.classList.toggle("open");
  c.classList.toggle("open");
}

function toggleBP(hdr) {
  const b = hdr.nextElementSibling,
    c = hdr.querySelector(".chev");

  b.classList.toggle("open");
  c.classList.toggle("open");
}

function isImport(line) {
  const s = line.replace(/^[+ -]/, "").trim();

  return s.startsWith("import ") || s.startsWith("import{") || s.startsWith("} from ");
}

function isTrailingWhitespaceOnly(del, add) {
  return (
    del.replace(/^-/, "").replace(/[ \t]+$/, "") === add.replace(/^\+/, "").replace(/[ \t]+$/, "")
  );
}

function esc(s) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function normWs(s) {
  return s.replaceAll(/\s+/g, " ").trim();
}

function toLines(input) {
  if (!input) {
    return [];
  }

  if (Array.isArray(input)) {
    return input;
  }

  if (isString(input)) {
    return input.split("\n");
  }

  return [];
}

function loadPrDiffs() {
  const el = document.getElementById("pr-diffs-json");

  if (!el) {
    return null;
  }

  try {
    return JSON.parse(el.textContent || "");
  } catch (error) {
    reportError(
      error instanceof Error
        ? error
        : new Error("Failed to parse PR diff JSON payload", { cause: error }),
    );

    return null;
  }
}

function detectMoves(dels, adds) {
  const TH = 3;

  const md = {},
    ma = {};

  for (let di = 0; di < dels.length; di++) {
    if (md[di]) {
      continue;
    }

    const db = [di];

    for (let d2 = di + 1; d2 < dels.length && d2 - di < 40; d2++) {
      if (dels[d2].consecutive && !md[d2]) {
        db.push(d2);
      } else {
        break;
      }
    }

    if (db.length < TH) {
      continue;
    }

    const dn = db.map((i) => {
      return normWs(dels[i].code);
    });

    for (let ai = 0; ai < adds.length; ai++) {
      if (ma[ai]) {
        continue;
      }

      const ab = [ai];

      for (let a2 = ai + 1; a2 < adds.length && a2 - ai < 40; a2++) {
        if (adds[a2].consecutive && !ma[a2]) {
          ab.push(a2);
        } else {
          break;
        }
      }

      if (ab.length < TH) {
        continue;
      }

      const an = ab.map((i) => {
        return normWs(adds[i].code);
      });

      const ml = Math.min(dn.length, an.length);
      let mc = 0;

      for (let m = 0; m < ml; m++) {
        if (dn[m] === an[m]) {
          mc++;
        }
      }

      if (mc >= TH && mc >= ml * 0.7) {
        for (let k = 0; k < ml; k++) {
          md[db[k]] = { exact: dn[k] === an[k] };
          ma[ab[k]] = { exact: dn[k] === an[k] };
        }

        break;
      }
    }
  }

  return { movedAdds: ma, movedDels: md };
}

/**
 * renderDiff(target, diffInput)
 *   target: DOM element, string ID, or CSS selector
 *   diffInput: array of diff lines, OR a single string (will be split on \n)
 */
function renderDiff(target, diffInput) {
  let el;

  if (isString(target)) {
    el = document.getElementById(target) || document.querySelector(target);
  } else {
    el = target;
  }

  if (!el) {
    return;
  }

  const lines = toLines(diffInput);

  if (!lines.length) {
    el.innerHTML = '<div style="padding:12px;color:#777;font-size:12px;">No diff data</div>';

    return;
  }

  const wsOut = [];

  for (let wi = 0; wi < lines.length; wi++) {
    if (lines[wi].startsWith("-")) {
      const dr = [lines[wi]];
      let wj = wi + 1;

      while (wj < lines.length && lines[wj].startsWith("-")) {
        dr.push(lines[wj]);
        wj++;
      }

      const ar = [];
      let wk = wj;

      while (wk < lines.length && lines[wk].startsWith("+")) {
        ar.push(lines[wk]);
        wk++;
      }

      if (dr.length === ar.length && dr.length > 0) {
        let allWs = true;

        for (let wc = 0; wc < dr.length; wc++) {
          if (!isTrailingWhitespaceOnly(dr[wc], ar[wc])) {
            allWs = false;
            break;
          }
        }

        if (allWs) {
          for (let wx = 0; wx < ar.length; wx++) {
            wsOut.push(" " + ar[wx].slice(1));
          }

          wi = wk - 1;
          continue;
        }
      }
    }

    wsOut.push(lines[wi]);
  }

  const dels = [],
    adds = [],
    parsed = [];

  let oL = 0,
    nL = 0,
    pD = false,
    pA = false;

  let oldRemaining = 0,
    newRemaining = 0;

  for (let pi = 0; pi < wsOut.length; pi++) {
    const line = wsOut[pi];
    const inHunk = oldRemaining > 0 || newRemaining > 0;

    if (
      !inHunk &&
      (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("diff "))
    ) {
      continue;
    }

    if (line.startsWith("@@")) {
      const hm = line.match(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/);

      if (hm) {
        oL = Number.parseInt(hm[1]);
        oldRemaining = Number.parseInt(hm[2] || "1");
        nL = Number.parseInt(hm[3]);
        newRemaining = Number.parseInt(hm[4] || "1");
      }

      parsed.push({ text: line, type: "hunk" });
      pD = false;
      pA = false;
      continue;
    }

    const hidden = isImport(line);

    if (line.startsWith("+")) {
      const ae = {
        code: line.slice(1),
        consecutive: pA,
        hidden,
        idx: parsed.length,
        newLine: nL,
        type: "add",
      };

      if (!hidden) {
        adds.push(ae);
      }

      parsed.push(ae);
      nL++;

      if (newRemaining > 0) {
        newRemaining--;
      }

      if (!hidden) {
        pA = true;
        pD = false;
      }
    } else if (line.startsWith("-")) {
      const de = {
        code: line.slice(1),
        consecutive: pD,
        hidden,
        idx: parsed.length,
        oldLine: oL,
        type: "del",
      };

      if (!hidden) {
        dels.push(de);
      }

      parsed.push(de);
      oL++;

      if (oldRemaining > 0) {
        oldRemaining--;
      }

      if (!hidden) {
        pD = true;
        pA = false;
      }
    } else {
      const c = line.startsWith(" ") ? line.slice(1) : line;
      parsed.push({ code: c, hidden, newLine: nL, oldLine: oL, type: "ctx" });
      oL++;
      nL++;

      if (oldRemaining > 0) {
        oldRemaining--;
      }

      if (newRemaining > 0) {
        newRemaining--;
      }

      if (!hidden) {
        pD = false;
        pA = false;
      }
    }
  }

  const mv = detectMoves(dels, adds);
  const rows = [];

  for (let ri = 0; ri < parsed.length; ri++) {
    const p = parsed[ri];

    if (p.hidden) {
      continue;
    } else if (p.type === "hunk") {
      rows.push(
        '<tr class="diff-hunk"><td class="diff-ln"></td><td class="diff-ln"></td><td class="diff-code">' +
          esc(p.text) +
          "</td></tr>",
      );
    } else if (p.type === "add") {
      let ai2 = -1;

      for (let fa = 0; fa < adds.length; fa++) {
        if (adds[fa].idx === p.idx) {
          ai2 = fa;
          break;
        }
      }

      const cls = mv.movedAdds[ai2]
        ? mv.movedAdds[ai2].exact
          ? "diff-moved-add"
          : "diff-moved-add-edited"
        : "diff-add";

      rows.push(
        '<tr class="' +
          cls +
          '"><td class="diff-ln"></td><td class="diff-ln">' +
          p.newLine +
          '</td><td class="diff-code">' +
          esc(p.code) +
          "</td></tr>",
      );
    } else if (p.type === "del") {
      let di2 = -1;

      for (let fd = 0; fd < dels.length; fd++) {
        if (dels[fd].idx === p.idx) {
          di2 = fd;
          break;
        }
      }

      const cls2 = mv.movedDels[di2]
        ? mv.movedDels[di2].exact
          ? "diff-moved-del"
          : "diff-moved-del-edited"
        : "diff-del";

      rows.push(
        '<tr class="' +
          cls2 +
          '"><td class="diff-ln">' +
          p.oldLine +
          '</td><td class="diff-ln"></td><td class="diff-code">' +
          esc(p.code) +
          "</td></tr>",
      );
    } else {
      rows.push(
        '<tr class="diff-ctx"><td class="diff-ln">' +
          p.oldLine +
          '</td><td class="diff-ln">' +
          p.newLine +
          '</td><td class="diff-code">' +
          esc(p.code) +
          "</td></tr>",
      );
    }
  }

  el.innerHTML = '<table class="diff-table"><tbody>' + rows.join("") + "</tbody></table>";
}

/* Auto-discovery: after DOM loads, find all [data-diff] elements and render diffs from pr-diffs-json. */
// Skill markup calls these from onclick attributes.
globalThis.toggle = toggle;

globalThis.toggleBP = toggleBP;

document.addEventListener("DOMContentLoaded", () => {
  const prDiffs = loadPrDiffs();

  if (!prDiffs) {
    return;
  }

  const els = document.querySelectorAll("[data-diff]");

  for (let i = 0; i < els.length; i++) {
    const key = els[i].getAttribute("data-diff");

    if (key && Object.hasOwn(prDiffs, key)) {
      renderDiff(els[i], prDiffs[key]);
    }
  }
});
