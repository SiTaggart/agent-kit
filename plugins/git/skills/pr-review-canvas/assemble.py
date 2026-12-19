"""Render a review from a trusted HTML body and a JSON patch map."""
import json
from pathlib import Path
import sys

body, patches, output = map(Path, sys.argv[1:])
root = Path(__file__).parent
data = json.dumps(json.loads(patches.read_text())).replace("<", r"\u003c")
page = (root / "template.html").read_text()
page = page.replace("/* INJECT_CSS */", (root / "styles.css").read_text())
page = page.replace("/* INJECT_JS */", (root / "renderer.js").read_text())
page = page.replace('{"__PR_DIFFS_PLACEHOLDER__":true}', data)
output.write_text(page.replace("<!-- INJECT_BODY -->", body.read_text(), 1))
