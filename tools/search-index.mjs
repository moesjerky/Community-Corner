// Keeps search.json up to date: the words printed on every page of every published issue, so the site can search inside the papers.
// Adds any issue that isn't in it yet (reads its PDF with pdftotext) and drops issues that were unpublished.
// Run from the site folder: node tools/search-index.mjs   (needs pdftotext: apt-get install poppler-utils)
// The share-pages GitHub robot runs this every hour and commits whatever changed.
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DB = "https://yamagpbcprjeltjbukad.supabase.co";
const KEY = "sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3";   // the public key the site itself uses

const res = await fetch(`${DB}/rest/v1/issues?select=num&published=eq.true&order=num.desc`, { headers: { apikey: KEY } });
if (!res.ok) throw new Error(`Supabase said ${res.status}`);
const nums = (await res.json()).map((r) => r.num);
if (!nums.length) throw new Error("No issues came back: not touching anything");

const old = existsSync("search.json") ? JSON.parse(readFileSync("search.json", "utf8")) : [];
const have = new Map(old.map((o) => [o.n, o]));
const tmp = mkdtempSync(join(tmpdir(), "cc-"));
let added = 0;
for (const n of nums) {
  if (have.has(n)) continue;
  const r = await fetch(`${DB}/storage/v1/object/public/issues/${n}/issue.pdf`);
  if (!r.ok) { console.log(`#${n}: no PDF yet`); continue; }
  const f = join(tmp, `${n}.pdf`);
  writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  const text = execFileSync("pdftotext", ["-enc", "UTF-8", f, "-"], { maxBuffer: 64 << 20 }).toString();
  const p = text.split("\f").map((t) => t.replace(/\s+/g, " ").trim());
  while (p.length > 1 && !p[p.length - 1]) p.pop();
  have.set(n, { n, p });
  added++;
  console.log(`#${n}: ${p.length} pages`);
}
rmSync(tmp, { recursive: true, force: true });
const keep = new Set(nums);
const out = [...have.values()].filter((o) => keep.has(o.n)).sort((a, b) => b.n - a.n);
if (!added && out.length === old.length) { console.log("search.json already up to date"); process.exit(0); }
writeFileSync("search.json", JSON.stringify(out));
console.log(`search.json: ${out.length} issues (${added} new)`);
