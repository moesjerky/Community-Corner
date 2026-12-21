// Draws a 1200x630 "giant title card" for every published issue at /i/<num>/card.png
// (the picture WhatsApp, iMessage and Google show when someone shares an issue link).
// Needs rsvg-convert (apt: librsvg2-bin) and the Lilita One font installed. The share-pages robot runs this hourly.
// Only redraws a card when its words change. Run from the site folder: node tools/share-cards.mjs
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const DB = "https://yamagpbcprjeltjbukad.supabase.co";
const KEY = "sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3";   // the public key the site itself uses
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const when = (d) => d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

export function card(i) {
  const title = (i.title || "").replace(/\s*-\s*/g, "-");
  // Lilita One letters are about half as wide as they are tall: shrink long titles to fit
  const ts = Math.round(Math.min(66, 700 / Math.max(1, title.length * 0.5)));
  const n = String(i.num), ns = n.length > 3 ? 150 : 200;
  const sub = [when(i.date), i.hebrew].filter(Boolean).join("  ·  ");
  const ss = Math.round(Math.min(30, 700 / Math.max(1, sub.length * 0.48)));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#0B1F3A"/>
<rect x="820" width="380" height="630" fill="#C3262E"/>
<rect x="808" width="12" height="630" fill="#F6E58D"/>
<g font-family="Lilita One, Arial Black, sans-serif">
<text x="64" y="92" font-size="25" letter-spacing="4" fill="#F6E58D">THE WEEKLY PAPER · POMONA &amp; MONSEY</text>
<text x="58" y="250" font-size="136" fill="#F6E58D">Community</text>
<text x="58" y="378" font-size="136" fill="#F6E58D">Corner</text>
<text x="62" y="${480 + Math.round(ts * 0.35)}" font-size="${ts}" fill="#FFFFFF">${esc(title)}</text>
<text x="64" y="572" font-size="${ss}" fill="#9FB3D1">${esc(sub)}</text>
<text x="1010" y="150" font-size="34" letter-spacing="6" fill="#FFFFFF" text-anchor="middle">ISSUE</text>
<text x="1010" y="${ns === 200 ? 370 : 345}" font-size="${ns}" fill="#FFFFFF" text-anchor="middle">${n}</text>
<text x="1010" y="572" font-size="24" fill="#FFFFFF" fill-opacity=".85" text-anchor="middle">community-corner.org</text>
</g></svg>`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { execFileSync("rsvg-convert", ["--version"]); } catch { console.log("No rsvg-convert here: skipping cards"); process.exit(0); }
  const res = await fetch(`${DB}/rest/v1/issues?select=num,title,date,hebrew&published=eq.true&order=num.desc`, { headers: { apikey: KEY } });
  if (!res.ok) throw new Error(`Supabase said ${res.status}`);
  let made = 0;
  for (const i of await res.json()) {
    const svg = card(i), hash = createHash("sha1").update(svg).digest("hex").slice(0, 12), dir = `i/${i.num}`;
    if (existsSync(`${dir}/card.png`) && existsSync(`${dir}/card.txt`) && readFileSync(`${dir}/card.txt`, "utf8") === hash) continue;
    mkdirSync(dir, { recursive: true });
    writeFileSync("/tmp/card.svg", svg);
    execFileSync("rsvg-convert", ["-w", "1200", "-h", "630", "/tmp/card.svg", "-o", `${dir}/card.png`]);
    writeFileSync(`${dir}/card.txt`, hash);
    made++;
  }
  console.log(`Cards drawn: ${made}`);
}
