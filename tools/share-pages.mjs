// Makes a small page for every published issue at /i/<num>/ so a shared link shows that issue's cover and title
// (WhatsApp, iMessage and Google don't run the site's JavaScript and ignore everything after the #).
// People who open one get sent straight on to the real issue at /#<num>.
// Also one page per column at /c/<column>-<num>/, and sitemap.xml. Run from the site folder: node tools/share-pages.mjs
// The share-pages GitHub robot runs this every hour and commits whatever changed.
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";

const SITE = "https://community-corner.org";
const DB = "https://yamagpbcprjeltjbukad.supabase.co";
const KEY = "sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3";   // the public key the site itself uses
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const when = (d) => d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

const res = await fetch(`${DB}/rest/v1/issues?select=num,title,date,hebrew,fun,columns&published=eq.true&order=num.desc`, { headers: { apikey: KEY } });
if (!res.ok) throw new Error(`Supabase said ${res.status}`);
const issues = await res.json();
if (!issues.length) throw new Error("No issues came back: not touching anything");

function page(i) {
  const name = `Community Corner #${i.num}${i.title ? ": " + i.title : ""}`;
  const cover = `${DB}/storage/v1/object/public/issues/${i.num}/cover.jpg`;
  const url = `${SITE}/i/${i.num}/`;
  const hasCard = existsSync(`i/${i.num}/card.png`), shot = hasCard ? `${SITE}/i/${i.num}/card.png?v=${existsSync(`i/${i.num}/card.txt`) ? readFileSync(`i/${i.num}/card.txt`, "utf8") : 1}` : cover;
  const cols = (i.columns || []).map((c) => c.name).filter(Boolean);
  const q = i.fun?.parsha?.question;
  let desc = [`The weekly paper for Pomona, Monsey, Wesley Hills and Montebello${i.hebrew ? ", " + i.hebrew : ""}.`,
    cols.length ? `Inside: ${cols.slice(0, 6).join(", ")}.` : "", q ? `Parsha Question: ${q}` : ""].filter(Boolean).join(" ");
  const short = desc.length > 300 ? desc.slice(0, 297).replace(/\s+\S*$/, "") + "..." : desc;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(name)}</title>
<meta name="description" content="${esc(short)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="The Community Corner">
<meta property="og:title" content="${esc(name)}">
<meta property="og:description" content="${esc(short)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${shot}">
<meta property="og:image:width" content="${hasCard ? 1200 : 720}">
<meta property="og:image:height" content="${hasCard ? 630 : 960}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "PublicationIssue", issueNumber: String(i.num), name, datePublished: i.date || undefined, image: cover, url, isPartOf: { "@type": "Periodical", name: "The Community Corner", url: SITE } }).replace(/</g, "\\u003c")}</script>
<script>location.replace("/#${i.num}")</script>
<style>body{margin:0;background:#0B1F3A;color:#fff;font:600 17px/1.5 Arial,sans-serif;text-align:center;padding:40px 16px}img{width:min(320px,80vw);border:4px solid #fff;display:block;margin:0 auto 20px}h1{margin:0 0 6px;font-size:30px}a{display:inline-block;margin-top:18px;background:#F2D06B;color:#0B1F3A;padding:14px 26px;text-decoration:none;font-weight:800}</style>
</head><body>
<img src="${cover}" alt="Cover of issue ${i.num}" width="720" height="960">
<h1>${esc(name)}</h1>
<p>${esc([when(i.date), i.hebrew].filter(Boolean).join(" · "))}</p>
${cols.length ? `<p>Inside: ${esc(cols.join(", "))}</p>` : ""}
<a href="/#${i.num}">Read this issue</a>
</body></html>
`;
}

let changed = 0;
const keep = new Set();
for (const i of issues) {
  const dir = `i/${i.num}`, file = `${dir}/index.html`, html = page(i);
  keep.add(String(i.num));
  if (existsSync(file) && readFileSync(file, "utf8") === html) continue;
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, html);
  changed++;
}
// an issue that was unpublished loses its page
if (existsSync("i")) for (const d of readdirSync("i")) if (!keep.has(d)) { rmSync(`i/${d}`, { recursive: true }); changed++; }

// ---------- one page per column per issue at /c/<column>-<num>/ so a shared column shows its own picture ----------
// Uses the same names and slugs as the site's Columns page (old ones from columns.json, newer ones from the database).
const slugify = (t) => String(t).toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const COLFIX = { "eg riddles": "EG Riddles", "kaylee’s riddles": "Kaylee's Riddles", "kaylee's riddles": "Kaylee's Riddles", "what's up? all about": "What's Up?", "what’s up? all about": "What's Up?", "poem of the week": "Poem of the Week" };
const BYFIX = { "chanalee": "Chanalee, The Challah Fairy", "the rabbi details": "The Rabbi", "gabriella & mikayla": "Gabriella and Mikayla", "gabriella": "Gabriella and Mikayla" };
const fixCol = (n) => COLFIX[String(n).toLowerCase()] || n, fixBy = (n) => BYFIX[String(n || "").toLowerCase()] || n || "";
const published = new Map(issues.map((i) => [i.num, i]));
const cols = [], have = new Set();
if (existsSync("columns.json")) {
  const d = JSON.parse(readFileSync("columns.json", "utf8"));
  for (const e of d.entries) {
    const [num, k, by, ar] = e;
    if (!published.has(num)) continue;
    cols.push({ num, name: d.columns[k], slug: d.slugs[k], by: fixBy(by), ar, img: `${SITE}/columns/${num}/${d.slugs[k]}.jpg` });
    have.add(num + "/" + d.slugs[k]);
  }
}
for (const i of issues) for (const c of i.columns || []) {
  if (!c || !c.name || !c.img) continue;
  const name = fixCol(c.name), slug = slugify(name);
  if (!slug || have.has(i.num + "/" + slug) || have.has(i.num + "/" + slugify(c.name))) continue;
  have.add(i.num + "/" + slug);
  cols.push({ num: i.num, name, slug, by: fixBy(c.by), ar: c.ar || 1, img: c.img });
}
function colPage(c) {
  const i = published.get(c.num) || {};
  const name = `${c.name}${c.by ? " by " + c.by : ""}`;
  const title = `${name} · Community Corner #${c.num}`;
  const url = `${SITE}/c/${c.slug}-${c.num}/`, go = `/#c-${c.slug}-${c.num}`;
  const desc = `From the Community Corner #${c.num}${i.title ? ", " + i.title : ""}${i.hebrew ? " (" + i.hebrew + ")" : ""}. The weekly paper for Pomona and Monsey.`;
  const w = 800, h = Math.round(800 / (c.ar || 1));
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="The Community Corner">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${esc(c.img)}">
<meta property="og:image:width" content="${w}">
<meta property="og:image:height" content="${h}">
<meta name="twitter:card" content="summary_large_image">
<script>location.replace(${JSON.stringify(go)})</script>
<style>body{margin:0;background:#0B1F3A;color:#fff;font:600 17px/1.5 Arial,sans-serif;text-align:center;padding:40px 16px}img{width:min(560px,90vw);height:auto;border:4px solid #fff;display:block;margin:0 auto 20px}h1{margin:0 0 6px;font-size:28px}a{display:inline-block;margin-top:18px;background:#F2D06B;color:#0B1F3A;padding:14px 26px;text-decoration:none;font-weight:800}</style>
</head><body>
<img src="${esc(c.img)}" alt="${esc(c.name)}, issue ${c.num}" width="${w}" height="${h}">
<h1>${esc(name)}</h1>
<p>Community Corner #${c.num}${i.title ? ": " + esc(i.title) : ""}</p>
<a href="${esc(go)}">Read it</a>
</body></html>
`;
}
const keepC = new Set();
for (const c of cols) {
  const id = `${c.slug}-${c.num}`, file = `c/${id}/index.html`, html = colPage(c);
  keepC.add(id);
  if (existsSync(file) && readFileSync(file, "utf8") === html) continue;
  mkdirSync(`c/${id}`, { recursive: true });
  writeFileSync(file, html);
  changed++;
}
if (existsSync("c")) for (const d of readdirSync("c")) if (!keepC.has(d)) { rmSync(`c/${d}`, { recursive: true }); changed++; }

// extra pages (made in Nota from pages/template.html) go in the sitemap too
const extra = readdirSync(".", { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "pages" && existsSync(`${d.name}/index.html`) && readFileSync(`${d.name}/index.html`, "utf8").includes("../pages/page.js")).map((d) => d.name).sort();
const today = new Date().toISOString().slice(0, 10);
const urls = [{ loc: `${SITE}/`, mod: issues[0].date || today }, ...extra.map((d) => ({ loc: `${SITE}/${d}/` })), ...issues.map((i) => ({ loc: `${SITE}/i/${i.num}/`, mod: i.date }))];
writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc>${u.mod ? `<lastmod>${u.mod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`);
console.log(`${issues.length} issues, ${cols.length} columns, ${changed} share pages written or removed`);
