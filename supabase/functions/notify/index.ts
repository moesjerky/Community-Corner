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
    const r = (await db.from("visits").select("event,path,ref,vid,mobile").gte("at", from).lt("at", to).order("at").range(k * 1000, k * 1000 + 999)).data ?? [];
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" } });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return json({ error: "RESEND_API_KEY missing" }, 500);
    const out = { subscribers: 0, welcomed: 0, checked: 0, messages: 0, summary: false };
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
    if (ny.getHours() >= 8 && st.summary !== today) {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const visits = (await db.from("visits").select("event,path,vid,mobile").gte("at", since).limit(20000)).data ?? [];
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
    if (ny.getDay() === 0 && ny.getHours() >= 9 && st2.weekly !== today) {
      await weekly(db, key, ny);
      await db.from("settings").upsert({ key: "notify_state", value: { ...st2, weekly: today } });
      (out as Record<string, unknown>).weekly = true;
    }
    return json(out);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
