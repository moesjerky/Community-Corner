// Sends the team alerts by email (through Resend):
//   - every new subscriber and every message sent from the website, as they come in
//   - a welcome email to every new subscriber, with the latest issue
//   - checks with Resend whether the emails we sent got delivered, bounced or were marked as spam
//   - one summary each morning: visitors, top pages, new subscribers, messages
//   - a bigger weekly report every Sunday morning (or right away with ?weekly=now, max once per 10 minutes)
// Called every few minutes by a database timer (pg_cron). Safe to call by anyone: it only sends what hasn't been sent yet,
// and the summary at most once a day.
import { createClient } from "npm:@supabase/supabase-js@2";

const TO = ["moshbeils@gmail.com", "submissions@ourcommunitycorner.com"];
const FROM = "Community Corner <news@community-corner.org>";
const SITE = "https://community-corner.org";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });

// every alert uses the same frame: navy banner with the logo, white card, gold label, and a button to the admin
function shell(label: string, body: string, button = { text: "Open admin", href: `${SITE}/admin/` }) {
  return `<!doctype html><html><head><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#EDE5D0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDE5D0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:#0B1F3A;padding:22px 26px;border-bottom:5px solid #F6E58D">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td><img src="${SITE}/img/cc-logo.png" width="150" alt="The Community Corner" style="display:block;height:auto;border:0"></td>
    <td align="right" style="font:bold 11px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#F6E58D">${esc(label)}</td>
  </tr></table></td></tr>
<tr><td style="background:#ffffff;padding:30px 28px 26px;font:15px/1.55 Arial,sans-serif;color:#0B1F3A">${body}
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:26px"><tr>
    <td style="background:#0E4C8A"><a href="${button.href}" style="display:inline-block;padding:13px 24px;font:bold 15px Arial,sans-serif;color:#ffffff;text-decoration:none">${esc(button.text)} &rarr;</a></td>
  </tr></table></td></tr>
<tr><td style="padding:16px 6px;font:12px/1.5 Arial,sans-serif;color:#6A5D70;text-align:center">Sent by the community-corner.org alert robot</td></tr>
</table></td></tr></table></body></html>`;
}
const head = (kick: string, big: string) =>
  `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#C3262E">${esc(kick)}</div><div style="font:bold 28px/1.15 Arial,sans-serif;color:#0B1F3A;margin:6px 0 18px">${big}</div>`;
const row = (k: string, v: unknown) => v ? `<tr><td style="padding:9px 14px 9px 0;border-top:1px solid #EEF0F3;color:#667180;font:13px Arial,sans-serif;white-space:nowrap;vertical-align:top;width:110px">${esc(k)}</td><td style="padding:9px 0;border-top:1px solid #EEF0F3;font:bold 15px Arial,sans-serif;color:#0B1F3A">${esc(v)}</td></tr>` : "";
const facts = (rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1px solid #EEF0F3">${rows}</table>`;

async function send(key: string, subject: string, html: string, replyTo?: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: TO, subject, html, ...(replyTo && /@/.test(replyTo) ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) throw new Error(`Resend: ${await r.text()}`);
  await new Promise((ok) => setTimeout(ok, 600)); // Resend allows 2 a second
}

// every visit row from a time window (the database hands them out 1,000 at a time)
async function allVisits(db: ReturnType<typeof createClient>, from: string, to: string) {
  const rows: { event: string; path: string; ref: string; vid: string; mobile: boolean }[] = [];
  for (let k = 0; k < 100; k++) {
    const r = (await db.from("visits_real").select("event,path,ref,vid,mobile").gte("at", from).lt("at", to).order("at").range(k * 1000, k * 1000 + 999)).data ?? [];
    rows.push(...r);
    if (r.length < 1000) break;
  }
  return rows;
}
const PAGE: Record<string, string> = { home: "Home", past: "Past Issues", fun: "Fun Stuff", sponsors: "Sponsors", contact: "Contact", subscribe: "Subscribe", about: "About", advertise: "Advertise", submit: "Send it in", zmanim: "Shabbos Times", search: "Search", columns: "Columns" };
const nice = (slug: string) => slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

async function weekly(db: ReturnType<typeof createClient>, key: string, ny: Date) {
  const now = Date.now(), wk = 7 * 24 * 3600 * 1000;
  const since = new Date(now - wk).toISOString(), before = new Date(now - 2 * wk).toISOString(), nowIso = new Date(now).toISOString();
  const v = await allVisits(db, since, nowIso), last = await allVisits(db, before, since);
  const people = new Set(v.map((x) => x.vid).filter(Boolean)).size, peopleLast = new Set(last.map((x) => x.vid).filter(Boolean)).size;
  const count = (rows: typeof v, ev: string, fix = (p: string) => p) => { const m = new Map<string, number>(); rows.filter((x) => x.event === ev && x.path).forEach((x) => { const k = fix(x.path); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  const list = (items: [string, number][], unit: string, n = 5) => items.length
    ? `<ol style="margin:0;padding-left:22px;font:15px/1.8 Arial,sans-serif">${items.slice(0, n).map(([k, c]) => `<li><b>${k}</b> <span style="color:#667180">· ${c} ${unit}${c === 1 ? "" : "s"}</span></li>`).join("")}</ol>`
    : `<p style="margin:0;color:#667180;font:15px Arial,sans-serif">Nothing yet</p>`;
  const label = (t: string) => `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#C3262E;margin:26px 0 8px">${t}</div>`;
  const reads = count(v, "read").map(([p, c]) => [`Issue #${esc(p)}`, c] as [string, number]);
  const shares = count(v, "share").map(([p, c]) => [/^c-/.test(p) ? esc(nice(p.slice(2))) + " (column)" : /^\d+$/.test(p) ? `Issue #${p}` : esc(nice(p)), c] as [string, number]);
  const searches = count(v, "search").map(([p, c]) => [`&ldquo;${esc(p)}&rdquo;`, c] as [string, number]);
  const pages = count(v, "view", (p) => PAGE[p] || (/^\d+$/.test(p) ? "An issue" : /^[cw]-/.test(p) ? "Columns" : "Other")).filter(([p]) => p !== "Other").map(([p, c]) => [esc(p), c] as [string, number]);
  const pdfs = v.filter((x) => x.event === "pdf").length;
  const phones = v.length ? Math.round(100 * v.filter((x) => x.mobile).length / v.length) : 0;
  const fromWa = new Set(v.filter((x) => x.ref === "w").map((x) => x.vid)).size, fromEmail = new Set(v.filter((x) => x.ref === "email").map((x) => x.vid)).size;
  const newSubs = (await db.from("subscribers").select("email,name,heard").gte("created_at", since).order("created_at", { ascending: false }).limit(200)).data ?? [];
  const allSubs = (await db.from("subscribers").select("email", { count: "exact", head: true }).eq("unsubscribed", false)).count ?? 0;
  const gone = (await db.from("subscribers").select("email", { count: "exact", head: true }).eq("unsubscribed", true)).count ?? 0;
  const heard = new Map<string, number>(); newSubs.forEach((s) => { const h = s.heard || "Not given"; heard.set(h, (heard.get(h) || 0) + 1); });
  const diff = peopleLast ? Math.round(100 * (people - peopleLast) / peopleLast) : 0;
  const trend = peopleLast ? `<span style="color:${diff >= 0 ? "#1E7B3A" : "#C3262E"};font-weight:bold">${diff >= 0 ? "&uarr;" : "&darr;"} ${Math.abs(diff)}%</span> vs the week before (${peopleLast})` : "";
  const big = (n: number | string, l: string, bg: string, fg: string) => `<td width="25%" style="padding:4px"><div style="background:${bg};padding:18px 6px 13px;text-align:center"><div style="font:bold 38px/1 Arial,sans-serif;color:${fg}">${n}</div><div style="font:bold 10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:${fg};margin-top:7px">${l}</div></div></td>`;
  const start = new Date(ny.getTime() - wk).toLocaleDateString("en-US", { month: "short", day: "numeric" }), end = ny.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const body = head(`Week of ${start} – ${end}`, "Your week on the site") +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${big(people, "Visitors", "#0B1F3A", "#F6E58D")}${big(v.length, "Page views", "#0E4C8A", "#ffffff")}${big(newSubs.length, "New subs", "#C3262E", "#ffffff")}${big(allSubs, "Total subs", "#F6E58D", "#0B1F3A")}</tr></table>` +
    (trend ? `<p style="margin:10px 4px 0;font:14px Arial,sans-serif;color:#0B1F3A">Visitors ${trend}</p>` : "") +
    label("Most read issues") + list(reads, "read") +
    label("New subscribers came from") + list([...heard].sort((a, b) => b[1] - a[1]).map(([h, c]) => [esc(h), c]), "sign-up", 8) +
    label("Most shared") + list(shares, "share") +
    label("What people searched") + list(searches, "search", 8) +
    label("Busiest pages") + list(pages, "view") +
    `<div style="height:20px"></div>` +
    facts(`${row("PDF downloads", pdfs || "0")}${row("On phones", `${phones}% of views`)}${row("From WhatsApp", fromWa ? `${fromWa} visitor${fromWa === 1 ? "" : "s"}` : "0")}${row("From the email", fromEmail ? `${fromEmail} visitor${fromEmail === 1 ? "" : "s"}` : "0")}${row("Unsubscribed (all time)", gone || "0")}`);
  await send(key, `Your week: ${people} visitors, ${newSubs.length} new subscriber${newSubs.length === 1 ? "" : "s"}`, shell("Weekly report", body, { text: "Open Analytics", href: `${SITE}/admin/` }));
}

/* ================= NOTA 7am brief (replaces the old daily summary + Sunday report) =================
   One scoreboard email per person: weather, zmanim, their to-dos + today, columns in, site numbers, new subs/messages.
   Sundays add the week's numbers. Moe gets his to TO[0]; Doni's goes to the submissions inbox (TO[1]). */
const NOTA_ON = true;          // the 7am Nota brief
const ALERT_EMAILS = false;    // instant new-subscriber / new-message emails (moved into Nota's Desk)
const G = "#C6F432", BG = "#0E1116", S1 = "#171C23", MUT = "#9AA4B1";
const nb = (n: unknown, label: string, sub = "") => `<td width="25%" valign="top" style="padding:4px"><div style="background:${S1};border-top:3px solid ${G};padding:14px 10px 12px">
  <div style="font:900 34px/1 Arial Black,Arial,sans-serif;color:${G}">${esc(n)}</div><div style="font:bold 11px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#F5F7FA;margin-top:6px">${esc(label)}</div>${sub ? `<div style="font:12px Arial,sans-serif;color:${MUT};margin-top:3px">${esc(sub)}</div>` : ""}</div></td>`;
const sec = (title: string, inner: string) => inner ? `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${G};margin:26px 0 8px">${esc(title)}</div>${inner}` : "";
const li = (a: string, b = "") => `<tr><td style="padding:7px 0;border-top:1px solid #252C36;font:15px Arial,sans-serif;color:#F5F7FA">${a}</td><td align="right" style="padding:7px 0;border-top:1px solid #252C36;font:13px Arial,sans-serif;color:${MUT};white-space:nowrap">${b}</td></tr>`;
const lis = (rows: string[]) => rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join("")}</table>` : "";
const wcode = (c: number) => c === 0 ? "Clear" : c <= 2 ? "Partly cloudy" : c === 3 ? "Cloudy" : c <= 48 ? "Fog" : c <= 57 ? "Drizzle" : c <= 67 ? "Rain" : c <= 77 ? "Snow" : c <= 82 ? "Showers" : c <= 86 ? "Snow showers" : "Storms";
const tm = (iso: string, tz = "America/New_York") => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz }).replace(" AM", "am").replace(" PM", "pm");

// ESPN, every sport (same list as nota/picks.js). id "all" = a sport with no teams, like F1.
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/";
const SPORT: Record<string, string> = { nfl: "football/nfl", nba: "basketball/nba", mlb: "baseball/mlb", nhl: "hockey/nhl", wnba: "basketball/wnba", cfb: "football/college-football", cbb: "basketball/mens-college-basketball", cbase: "baseball/college-baseball", ufl: "football/ufl", mls: "soccer/usa.1", nwsl: "soccer/usa.nwsl", epl: "soccer/eng.1", liga: "soccer/esp.1", bund: "soccer/ger.1", seri: "soccer/ita.1", lig1: "soccer/fra.1", ligamx: "soccer/mex.1", natl: "soccer/fifa.world", afl: "australian-football/afl", golf: "golf/pga", f1: "racing/f1", nascar: "racing/nascar-premier", indy: "racing/irl", ufc: "mma/ufc", atp: "tennis/atp", wta: "tennis/wta" };
const FOLLOW = ["golf", "f1", "nascar", "indy", "ufc", "atp", "wta"];
const okTeam = (t: any) => !!SPORT[t?.[0]] && (FOLLOW.includes(t[0]) ? t[1] === "all" : /^(\d{1,7}|[a-z]{2,5})$/.test(String(t[1])));
const espn = async (u: string): Promise<any> => { try { const r = await fetch(ESPN + u, { signal: AbortSignal.timeout(9000) }); return r.ok ? await r.json() : null; } catch { return null; } };
const board = (lg: string) => espn(SPORT[lg] + "/scoreboard" + (lg === "cfb" ? "?groups=80&limit=300" : lg === "cbb" ? "?groups=50&limit=400" : ""));
async function season(lg: string, id: string): Promise<{ team: any; events: any[] }> {
  const b = `${SPORT[lg]}/teams/${id}/schedule`, d = new Date(), y = d.getFullYear() - (d.getMonth() < 6 ? 1 : 0);
  const L = await Promise.all((SPORT[lg].startsWith("soccer/") ? [b, b + "?fixture=true"] : lg === "cfb" ? [`${b}?season=${y}&seasontype=2`, `${b}?season=${y}&seasontype=3`] : [b]).map(espn));
  const m = new Map<string, any>(); for (const r of L) for (const e of r?.events ?? []) if (e.competitions?.[0]) m.set(e.id, e);
  return { team: L.find((r) => r?.team)?.team, events: [...m.values()].sort((a, c) => +new Date(a.date) - +new Date(c.date)) };
}
async function followed(lg: string) {   // the event on now (or the last one) with who won or leads, and the next one
  const b = await board(lg), e = b?.events?.[0], c = (e?.competitions ?? []).at(-1), P = (c?.competitors ?? []) as any[], over = c?.status?.type?.completed;
  const w = P.find((p) => p.winner) ?? (lg !== "ufc" ? P.find((p) => p.order === 1) : null), who = w?.athlete?.displayName;
  const nx = (b?.leagues?.[0]?.calendar ?? []).find((x: any) => x.label && x.label !== e?.name && +new Date(x.startDate) > Date.now());
  return { event: e?.name as string | undefined, date: e?.date as string | undefined, state: e?.status?.type?.state as string | undefined, result: who && (over || c?.status?.type?.state === "in") ? `${who} ${over ? "won" : "leads"}${lg === "golf" && w.score ? " at " + w.score : ""}` : "", next: nx ? { name: nx.label as string, date: nx.startDate as string } : null };
}
async function notaBrief(db: ReturnType<typeof createClient>, key: string, ny: Date, onlyTo?: string) {
  const ymd = ny.toLocaleDateString("en-CA");
  const now = Date.now(), day = 864e5, iso = (t: number) => new Date(t).toISOString();
  const get = async (u: string) => { try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch { return null; } };
  // shared numbers (same for everyone)
  const [latestIs] = await Promise.all([
    db.from("issues").select("num").eq("published", true).order("num", { ascending: false }).limit(1),
  ]);
  const next = ((latestIs as any).data?.[0]?.num ?? 0) + 1;
  const visits = await allVisits(db, iso(now - day), iso(now + 60e3));
  const people = new Set(visits.map((v) => v.vid).filter(Boolean)).size;
  const views = visits.filter((v) => v.event === "view").length || visits.length;
  const reads = new Map<string, number>(); visits.filter((v) => v.event === "read").forEach((v) => reads.set(v.path, (reads.get(v.path) || 0) + 1));
  const top = [...reads].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const [ns, allSubs, waiting, newMsgs, ws, posts, skips] = await Promise.all([
    db.from("subscribers").select("name,email,created_at").gte("created_at", iso(now - day)).order("created_at", { ascending: false }).limit(10),
    db.from("subscribers").select("email", { count: "exact", head: true }).eq("unsubscribed", false),
    db.from("submissions").select("id", { count: "exact", head: true }).eq("done", false),
    db.from("submissions").select("name,kind,created_at").gte("created_at", iso(now - day)).order("created_at", { ascending: false }).limit(8),
    db.from("writers").select("id,name,col").eq("active", true),
    db.from("writer_posts").select("writer_id").eq("issue", next),
    db.from("writer_skips").select("writer_id").eq("issue", next),
  ]);
  const sent = new Set(((posts as any).data ?? []).map((p: any) => p.writer_id)), skip = new Set(((skips as any).data ?? []).map((p: any) => p.writer_id));
  const due = ((ws as any).data ?? []).filter((w: any) => !skip.has(w.id) && String(w.col ?? "").trim());
  const missing = due.filter((w: any) => !sent.has(w.id));
  // the week (Sundays)
  let week = "";
  if (ny.getDay() === 0) {
    const wk = await allVisits(db, iso(now - 7 * day), iso(now)), prev = await allVisits(db, iso(now - 14 * day), iso(now - 7 * day));
    const wp = new Set(wk.map((v) => v.vid).filter(Boolean)).size, pp = new Set(prev.map((v) => v.vid).filter(Boolean)).size;
    const wsub = (await db.from("subscribers").select("email", { count: "exact", head: true }).gte("created_at", iso(now - 7 * day))).count ?? 0;
    const pdf = wk.filter((v) => v.event === "pdf").length, ph = wk.length ? Math.round(100 * wk.filter((v) => v.mobile).length / wk.length) : 0;
    const chg = pp ? Math.round(100 * (wp - pp) / pp) : 0;
    week = sec("This week", `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${nb(wp, "Visitors", pp ? `${chg >= 0 ? "+" : ""}${chg}% vs last week` : "")}${nb(wk.length, "Page views")}${nb(wsub, "New subs")}${nb(pdf, "PDFs", `${ph}% on phones`)}</tr></table>`);
  }
  // weather + zmanim for one town (picked in Nota > Plugs > Your town; Monsey if they didn't pick)
  const isFri = ny.getDay() === 5;
  const HOME = { n: "Monsey", lat: 41.111, lon: -74.069, tz: "America/New_York" };
  const towns = new Map<string, Promise<any>>();
  const townInfo = (t: any) => {
    const T = t && Number.isFinite(t.lat) && Number.isFinite(t.lon) && typeof t.tz === "string" ? t : HOME, k = `${T.lat},${T.lon}`;
    if (!towns.has(k)) towns.set(k, (async () => {
      const tz = encodeURIComponent(T.tz);
      const [w, z] = await Promise.all([
        get(`https://api.open-meteo.com/v1/forecast?latitude=${T.lat}&longitude=${T.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&temperature_unit=fahrenheit&timezone=${tz}&forecast_days=1`),
        get(`https://www.hebcal.com/zmanim?cfg=json&latitude=${T.lat}&longitude=${T.lon}&tzid=${tz}&date=${ymd}`),
      ]) as any[];
      const zz = z?.times ?? {}, at = (x: string) => tm(x, T.tz);
      const candles = isFri && zz.sunset ? at(new Date(new Date(zz.sunset).getTime() - 18 * 60e3).toISOString()) : "";
      return {
        name: String(T.n || "Monsey").slice(0, 40),
        temp: w?.current ? `${Math.round(w.current.temperature_2m)}°` : "–",
        sub: w?.daily ? `${wcode(w.current.weather_code)} · H ${Math.round(w.daily.temperature_2m_max[0])}° L ${Math.round(w.daily.temperature_2m_min[0])}°` : "",
        zLine: [zz.sunrise && `Sunrise ${at(zz.sunrise)}`, zz.sofZmanShma && `Shema by ${at(zz.sofZmanShma)}`, zz.sunset && `Sunset ${at(zz.sunset)}`, candles && `<b style="color:${G}">Candles ${candles}</b>`].filter(Boolean).join(" &nbsp;·&nbsp; "),
      };
    })());
    return towns.get(k)!;
  };
  const prefs = ((await db.from("nota_prefs").select("who,data")).data ?? []) as any[];
  // Nota may still be locked for everyone but the owner (Nota > Plugs > Doni's access): then their button goes to the admin
  const notaOpen = (await db.from("settings").select("value").eq("key", "nota_open").maybeSingle()).data?.value?.on === true;
  const canNota = (who: string) => who === TO[0] || notaOpen;
  const RCPT = [{ to: TO[0], who: TO[0], name: "Moe" }, { to: TO[1], who: TO[1], name: "Doni" }].filter((r) => !onlyTo || r.to === onlyTo);
  const dateTxt = ny.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  let sentN = 0;
  for (const r of RCPT) {
    const pr = prefs.find((p) => p.who === r.who)?.data ?? {};
    if (pr.brief === false || pr.plugs?.brief === false) continue;   // turned off in Plugs
    // their teams from Plugs; before they pick any, the old single NFL pick (Moe: Jets)
    const old = pr.team || (r.who === TO[0] ? "nyj" : "");
    const teams = ((Array.isArray(pr.teams) ? pr.teams : old ? [["nfl", old]] : []) as any[]).filter(okTeam).slice(0, 15);
    const town = await townInfo(pr.town);
    const t0 = new Date(ny); t0.setHours(0, 0, 0, 0);
    const startUtc = new Date(now - (ny.getTime() - t0.getTime())), endUtc = new Date(startUtc.getTime() + day);
    const [tasks, evs] = await Promise.all([
      db.from("nota_items").select("title,due,owner,shared,assignee").eq("kind", "task").eq("done", false).or(`owner.eq.${r.who},shared.eq.true`).order("due", { ascending: true, nullsFirst: false }).limit(40),
      db.from("nota_items").select("title,due,data").eq("kind", "event").or(`owner.eq.${r.who},shared.eq.true`).gte("due", startUtc.toISOString()).lt("due", endUtc.toISOString()).order("due"),
    ]);
    const mine = ((tasks as any).data ?? []).filter((x: any) => x.owner === r.who || !x.assignee || x.assignee === r.who);
    const games = (await Promise.all(teams.map(async ([lg, id]) => {
      if (id === "all") {
        const f = await followed(lg), md = (x: string) => esc(new Date(x).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }));
        return [f.event ? li(`${esc(f.event)}${f.result ? `: <b>${esc(f.result)}</b>` : ""}`, f.date ? md(f.date) : "") : "", f.next ? li(`Next: <b>${esc(f.next.name)}</b>`, md(f.next.date)) : ""];
      }
      const evts = (await season(lg, String(id))).events;
      const nx = evts.find((e) => new Date(e.date).getTime() > now - 4 * 3600e3 && e.competitions?.[0]?.status?.type?.state !== "post");
      const last = [...evts].reverse().find((e) => e.competitions?.[0]?.status?.type?.state === "post");
      const score = (e: any) => (e?.competitions?.[0]?.competitors ?? []).map((c: any) => `${c.team?.abbreviation} ${c.score?.displayValue ?? c.score ?? ""}`).join(" – ");
      return [last ? li(`Last: ${esc(score(last))}`) : "", nx ? li(`Next: <b>${esc(nx.shortName ?? nx.name ?? "")}</b>`, esc(new Date(nx.date).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }))) : ""];
    }))).flat().filter(Boolean);
    const body = `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:${G}">${esc(dateTxt)}</div>
      <div style="font:900 44px/1 Arial Black,Arial,sans-serif;color:#F5F7FA;margin:8px 0 18px">Morning, ${esc(r.name)}.</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${nb(town.temp, town.name, town.sub)}${nb(mine.length, "To-dos", mine.length ? "open" : "all clear")}${nb(`${due.length - missing.length}/${due.length}`, "Columns", `for #${next}`)}${nb(people, "Visitors", "yesterday")}</tr>
      <tr>${nb(views, "Page views", "yesterday")}${nb(((ns as any).data ?? []).length, "New subs", `${(allSubs as any).count ?? 0} total`)}${nb((waiting as any).count ?? 0, "Messages", "waiting")}${nb(((evs as any).data ?? []).length, "Today", "on the calendar")}</tr></table>
      ${town.zLine ? `<div style="margin:14px 0 0;padding:12px 14px;background:${S1};font:14px Arial,sans-serif;color:#F5F7FA">${town.zLine}</div>` : ""}
      ${sec("Today", lis(((evs as any).data ?? []).map((e: any) => li(esc(e.title), e.data?.allDay ? "all day" : tm(e.due)))))}
      ${sec("To-do", lis(mine.slice(0, 6).map((x: any) => li(esc(x.title), x.due ? esc(new Date(x.due).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" })) : ""))))}
      ${sec(`Missing for #${next}`, lis(missing.slice(0, 12).map((m: any) => li(esc(m.name), esc(m.col)))))}
      ${sec("New on the site", lis([...((newMsgs as any).data ?? []).map((m: any) => li(`Message: <b>${esc(m.name)}</b>`, esc(m.kind))), ...((ns as any).data ?? []).map((s: any) => li(`Subscribed: <b>${esc(s.name || s.email)}</b>`))]))}
      ${sec("Most read yesterday", lis(top.map(([p, n]) => li(`Issue #${esc(p)}`, `${n} read${n === 1 ? "" : "s"}`))))}
      ${sec("Your teams", lis(games))}
      ${week}`;
    const html = `<!doctype html><html><head><meta name="color-scheme" content="dark light"></head><body style="margin:0;padding:0;background:${BG}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG}"><tr><td align="center" style="padding:26px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td style="padding:0 4px">
<div style="font:900 22px Arial Black,Arial,sans-serif;color:${G};letter-spacing:1px;margin-bottom:16px">NOTA</div>${body}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:28px"><tr><td style="background:${G}"><a href="${SITE}/${canNota(r.who) ? "nota" : "admin"}/" style="display:inline-block;padding:14px 24px;font:bold 15px Arial,sans-serif;color:${BG};text-decoration:none">${canNota(r.who) ? "Open Nota" : "Open admin"} &rarr;</a></td></tr></table>
<div style="margin-top:22px;font:12px Arial,sans-serif;color:#5D6773">Nota by MBWEBS · ${canNota(r.who) ? "turn this off in Nota &rarr; Plugs" : "ask Moe to turn this off"}</div></td></tr></table></td></tr></table></body></html>`;
    const subj = `${town.temp} · ${mine.length} to-do${mine.length === 1 ? "" : "s"} · ${due.length - missing.length}/${due.length} columns · ${people} visitors`;
    const rr = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Nota <news@community-corner.org>", to: [r.to], subject: subj, html }) });
    if (!rr.ok) throw new Error(`Resend: ${await rr.text()}`);
    sentN++;
    await new Promise((ok) => setTimeout(ok, 600));
  }
  return sentN;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" } });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return json({ error: "RESEND_API_KEY missing" }, 500);
    const out = { subscribers: 0, welcomed: 0, checked: 0, messages: 0, summary: false };
    if (new URL(req.url).searchParams.get("brief") === "now") {   // test: send Moe's Nota brief right now (max once per 10 minutes)
      const st0 = (await db.from("settings").select("value").eq("key", "notify_state").maybeSingle()).data?.value ?? {};
      if (st0.briefTest && Date.now() - st0.briefTest < 10 * 60 * 1000) return json({ error: "wait 10 minutes between tests" }, 429);
      await db.from("settings").upsert({ key: "notify_state", value: { ...st0, briefTest: Date.now() } });
      return json({ brief: await notaBrief(db, key, new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" })), TO[0]) });
    }
    if (new URL(req.url).searchParams.get("weekly") === "now") {
      const st0 = (await db.from("settings").select("value").eq("key", "notify_state").maybeSingle()).data?.value ?? {};
      if (st0.weeklyTest && Date.now() - st0.weeklyTest < 10 * 60 * 1000) return json({ error: "wait 10 minutes between tests" }, 429);
      await weekly(db, key, new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" })));
      await db.from("settings").upsert({ key: "notify_state", value: { ...st0, weeklyTest: Date.now() } });
      return json({ weekly: "sent" });
    }

    // 0) welcome emails (with the latest issue) to new subscribers, and anyone who signed back up
    const fresh = (await db.from("subscribers").select("email,name,token").is("welcomed_at", null).eq("unsubscribed", false).order("created_at").limit(20)).data ?? [];
    if (fresh.length) {
      const latest = (await db.from("issues").select("num,title,date").eq("published", true).order("num", { ascending: false }).limit(1).maybeSingle()).data;
      for (const s of fresh) {
        const unsub = `${SITE}/unsubscribe.html?t=${s.token}`, first = esc(String(s.name || "").trim().split(/\s+/)[0] || "");
        const cover = latest ? `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/issues/${latest.num}/cover.jpg` : "";
        const html = shell("Welcome", head("You're in", `Welcome${first ? ", " + first : ""}! The Community Corner comes to this inbox every Friday morning.`) +
          (latest ? `<p style="margin:0 0 16px">Here's this week's paper so you don't have to wait:</p>
            <a href="${SITE}/#${latest.num}"><img src="${cover}" width="260" alt="Issue #${latest.num} cover" style="display:block;width:260px;max-width:100%;height:auto;border:3px solid #0B1F3A"></a>
            <p style="margin:12px 0 0;font:bold 16px Arial,sans-serif">Issue #${latest.num}${latest.title ? ": " + esc(latest.title) : ""}</p>` : "") +
          `<p style="margin:18px 0 0;font:14px Arial,sans-serif;color:#667180">Tip: drag this email to your Primary tab (or add news@community-corner.org to your contacts) so the paper never lands in spam.</p>
           <p style="margin:10px 0 0;font:12px Arial,sans-serif;color:#667180">Didn't sign up? <a href="${unsub}" style="color:#667180">Unsubscribe</a>.</p>`,
          latest ? { text: `Read issue #${latest.num}`, href: `${SITE}/#${latest.num}` } : { text: "Visit the site", href: SITE });
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: FROM, to: [s.email], reply_to: TO[1], subject: latest ? `Welcome to the Community Corner (+ issue #${latest.num})` : "Welcome to the Community Corner", html,
            text: `Welcome to the Community Corner! The paper comes to this inbox every Friday morning.${latest ? `\n\nThis week's issue #${latest.num}: ${SITE}/#${latest.num}` : ""}\n\nUnsubscribe: ${unsub}`,
            headers: { "List-Unsubscribe": `<${unsub}>` } }),
        });
        const id = r.ok ? (await r.json()).id : "";
        await db.from("subscribers").update({ welcomed_at: new Date().toISOString(), last_id: id || null, last_what: "Welcome", last_event: r.ok ? "sent" : "failed", last_at: new Date().toISOString() }).eq("email", s.email);
        out.welcomed++;
        await new Promise((ok) => setTimeout(ok, 600));
      }
    }
    // 0b) ask Resend what happened to recent emails (delivered / bounced / marked as spam)
    const pending = (await db.from("subscribers").select("email,last_id,last_event").not("last_id", "is", null)
      .in("last_event", ["sent", "scheduled", "queued", "delivery_delayed", "opened", "clicked"]).gte("last_at", new Date(Date.now() - 4 * 864e5).toISOString()).limit(40)).data ?? [];
    for (const p of pending) {
      const r = await fetch(`https://api.resend.com/emails/${p.last_id}`, { headers: { Authorization: `Bearer ${key}` } });
      if (r.ok) { const ev = (await r.json()).last_event; if (ev && ev !== p.last_event) await db.from("subscribers").update({ last_event: ev }).eq("email", p.email); out.checked++; }
      await new Promise((ok) => setTimeout(ok, 550));
    }

    // 1) new subscribers
    const subs = (await db.from("subscribers").select("*").is("notified_at", null).order("created_at").limit(20)).data ?? [];
    for (const s of subs) {
      if (!ALERT_EMAILS) { await db.from("subscribers").update({ notified_at: new Date().toISOString() }).eq("email", s.email); out.subscribers++; continue; }   // shown on Nota's Desk instead
      await send(key, `New subscriber: ${s.name || s.email}`, shell("New subscriber",
        head("New subscriber", `${esc(s.name || s.email)} just signed up`) +
        facts(`${row("Name", s.name)}${row("Email", s.email)}${row("Phone", s.phone)}${row("Address", s.address)}${row("Shul", s.shul)}${row("Heard from", s.heard)}`) +
        `<p style="margin:16px 0 0;font:14px Arial,sans-serif;color:#667180">Hit Reply to write back to them.</p>`,
        { text: "See all subscribers", href: `${SITE}/admin/` }), s.email);
      await db.from("subscribers").update({ notified_at: new Date().toISOString() }).eq("email", s.email);
      out.subscribers++;
    }

    // 2) new messages from the website
    const msgs = (await db.from("submissions").select("*").is("notified_at", null).order("created_at").limit(20)).data ?? [];
    for (const m of msgs) {
      if (!ALERT_EMAILS) { await db.from("submissions").update({ notified_at: new Date().toISOString() }).eq("id", m.id); out.messages++; continue; }   // shown on Nota's Desk instead
      let photo = "";
      if (m.photo) { const u = await db.storage.from("submissions").createSignedUrl(m.photo, 60 * 60 * 24 * 7); if (u.data) photo = `<p style="margin:16px 0 0"><a href="${u.data.signedUrl}"><img src="${u.data.signedUrl}" width="220" alt="Photo they sent" style="display:block;border:3px solid #0B1F3A;max-width:100%;height:auto"></a><span style="font:12px Arial,sans-serif;color:#667180">Photo link works for 7 days</span></p>`; }
      await send(key, `New message: ${m.kind} from ${m.name}`, shell("New message",
        head(m.kind, `From ${esc(m.name)}`) + facts(`${row("Contact", m.contact)}`) +
        `<div style="white-space:pre-wrap;margin:18px 0 0;padding:16px 18px;background:#F5F6F8;border-left:5px solid #F6E58D;font:15px/1.6 Arial,sans-serif;color:#0B1F3A">${esc(m.message)}</div>${photo}`,
        { text: "Open the Inbox", href: `${SITE}/admin/` }), m.contact);
      await db.from("submissions").update({ notified_at: new Date().toISOString() }).eq("id", m.id);
      out.messages++;
    }

    // 3) morning summary, once a day, at 8 AM New York time or later
    const ny = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
    const today = ny.toISOString().slice(0, 10);
    const st = (await db.from("settings").select("value").eq("key", "notify_state").maybeSingle()).data?.value ?? {};
    // 3a) NOTA 7am brief (one per person), replaces 3) and 4)
    if (NOTA_ON && ny.getHours() >= 7 && st.brief !== today) {
      await db.from("settings").upsert({ key: "notify_state", value: { ...st, brief: today } });   // mark first so a slow send can't double up
      (out as Record<string, unknown>).brief = await notaBrief(db, key, ny);
    }
    if (!NOTA_ON && ny.getHours() >= 8 && st.summary !== today) {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const visits = (await db.from("visits_real").select("event,path,vid,mobile").gte("at", since).limit(20000)).data ?? [];
      const people = new Set(visits.map((v) => v.vid).filter(Boolean)).size;
      const phones = visits.filter((v) => v.mobile).length;
      const reads = new Map<string, number>();
      visits.filter((v) => v.event === "read").forEach((v) => reads.set(v.path, (reads.get(v.path) || 0) + 1));
      const top = [...reads].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p, n]) => `<li><b>Issue #${esc(p)}</b> <span style="color:#667180">· ${n} read${n === 1 ? "" : "s"}</span></li>`).join("") || "<li>No issues opened</li>";
      const pdfs = visits.filter((v) => v.event === "pdf").length;
      const newSubs = (await db.from("subscribers").select("email", { count: "exact", head: true }).gte("created_at", since)).count ?? 0;
      const allSubs = (await db.from("subscribers").select("email", { count: "exact", head: true }).eq("unsubscribed", false)).count ?? 0;
      const newMsgs = (await db.from("submissions").select("id", { count: "exact", head: true }).gte("created_at", since)).count ?? 0;
      const big = (n: number, l: string, bg: string, fg: string) => `<td width="25%" style="padding:4px"><div style="background:${bg};padding:16px 6px 12px;text-align:center"><div style="font:bold 34px/1 Arial,sans-serif;color:${fg}">${n}</div><div style="font:bold 10px Arial,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:${fg};margin-top:6px">${l}</div></div></td>`;
      const dateTxt = ny.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
      await send(key, `Yesterday on the site: ${people} visitor${people === 1 ? "" : "s"}, ${newSubs} new subscriber${newSubs === 1 ? "" : "s"}`, shell("Daily summary",
        head(dateTxt, "The last 24 hours") +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${big(people, "Visitors", "#0B1F3A", "#F6E58D")}${big(visits.length, "Page views", "#0E4C8A", "#ffffff")}${big(newSubs, "New subs", "#C3262E", "#ffffff")}${big(newMsgs, "Messages", "#F6E58D", "#0B1F3A")}</tr></table>
        <div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#C3262E;margin:24px 0 8px">Most read</div>
        <ol style="margin:0 0 14px;padding-left:22px;font:15px/1.8 Arial,sans-serif">${top}</ol>` +
        facts(`${row("PDF downloads", pdfs)}${row("On phones", phones ? `${phones} views` : "")}${row("Subscribers", allSubs)}`),
        { text: "Open Analytics", href: `${SITE}/admin/` }));
      await db.from("settings").upsert({ key: "notify_state", value: { ...st, summary: today } });
      out.summary = true;
    }
    // 4) Sunday weekly report, once a week, at 9 AM New York time or later
    const st2 = (await db.from("settings").select("value").eq("key", "notify_state").maybeSingle()).data?.value ?? {};
    if (!NOTA_ON && ny.getDay() === 0 && ny.getHours() >= 9 && st2.weekly !== today) {
      await weekly(db, key, ny);
      await db.from("settings").upsert({ key: "notify_state", value: { ...st2, weekly: today } });
      (out as Record<string, unknown>).weekly = true;
    }
    return json(out);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
