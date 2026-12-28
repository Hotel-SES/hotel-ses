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
