/**
 * Applies many exact-text replacements across files in one run, for large mechanical
 * edits (an agent's tool, or yours).
 *
 *   node scripts/apply_edits.mjs <root> <edits.mjs>
 *
 * edits.mjs default-exports { "path/from/root": [[oldText, newText], ...], ... }.
 * oldText is a string (first match replaced) or a RegExp. Line endings are kept (CRLF
 * files stay CRLF). Every oldText that is not found is reported, and the exit code is 1.
 *
 * newText is inserted as is: `$$`, `$&` and `$1` are not special (a function replacer is
 * used), so SQL dollar quotes survive. Never use String.replace with a string replacement
 * for such edits: `$$` collapses to `$`.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [root, editsFile] = process.argv.slice(2);
if (!root || !editsFile) {
  console.error("usage: node scripts/apply_edits.mjs <root> <edits.mjs>");
  process.exit(2);
}
const { default: edits } = await import(pathToFileURL(path.resolve(editsFile)).href);
let missing = 0;
for (const [f, subs] of Object.entries(edits)) {
  const file = path.join(root, f);
  let s = fs.readFileSync(file, "utf8");
  const crlf = s.includes("\r\n");
  s = s.replace(/\r\n/g, "\n");
  for (const [a, b] of subs) {
    const found = a instanceof RegExp ? a.test(s) : s.includes(a);
    if (!found) {
      console.log("MISSING", f, JSON.stringify(String(a).slice(0, 80)));
      missing++;
      continue;
    }
    if (a instanceof RegExp) a.lastIndex = 0;
    s = s.replace(a, () => b);
  }
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, "\r\n") : s);
}
console.log(missing ? `${missing} missing` : "all ok");
process.exit(missing ? 1 : 0);
