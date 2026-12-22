// NOTA v2 by MBWEBS: the helper robot for the Nota page (/nota/). Admins only (except Google's sign-in redirect).
// Google (Gmail, Calendar, Drive, Contacts) for each admin's own account(s), plus free news + markets for Desk.
// The "ai" robot calls this too (with the server key) so Nota can do your emails and calendar in Talk.
//
// POST { action, ... } with the admin's login (Authorization header). Actions:
//   config, google_start, google_disconnect, gmail_list, gmail_read, gmail_draft, gmail_send, gmail_modify,
//   cal_events, cal_add, cal_move, drive_search, drive_read, drive_save, contacts_search, news
// GET ?code=&state=  <- Google sends the browser back here after "Allow".
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (Moe adds them; until then Google shows "needs setup").
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GID = Deno.env.get("GOOGLE_CLIENT_ID") ?? "";
const GSECRET = Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "";
const REDIRECT = `${URL_}/functions/v1/nota`;
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.modify", "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/contacts.readonly"];
const BACK_OK = /^(https:\/\/(www\.)?community-corner\.org|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)\//;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-nota-who" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(URL_, SERVICE, { auth: { persistSession: false } });
class Oops extends Error {}

/* ---------------- Google tokens ---------------- */
async function accounts(who: string, only?: string) {
  let q = db.from("nota_google").select("*").eq("who", who);
  if (only) q = q.eq("email", only);
  const r = (await q).data ?? [];
  if (!r.length) throw new Oops(only ? `${only} isn't connected.` : "Google isn't connected. Connect it in Plugs.");
  return r;
}
async function token(a: any): Promise<string> {
  if (a.access_token && a.expires_at && new Date(a.expires_at).getTime() > Date.now() + 60e3) return a.access_token;
  if (!a.refresh_token) throw new Oops(`Google needs you to reconnect ${a.email} (Plugs).`);
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: GID, client_secret: GSECRET, refresh_token: a.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json();
  if (!r.ok) {
    if (j.error === "invalid_grant") await db.from("nota_google").update({ refresh_token: null, access_token: null }).eq("who", a.who).eq("email", a.email);
    throw new Oops(`Google needs you to reconnect ${a.email} (Plugs). It disconnects about once a week while Nota is a test app.`);
  }
  const exp = new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString();
  await db.from("nota_google").update({ access_token: j.access_token, expires_at: exp }).eq("who", a.who).eq("email", a.email);
  a.access_token = j.access_token; a.expires_at = exp;
  return j.access_token;
}
async function g(a: any, url: string, init: RequestInit = {}) {
  const t = await token(a);
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  if (r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Oops(`Google said: ${j.error?.message ?? r.status}`);
  return j;
}

/* ---------------- Gmail ---------------- */
const hdr = (m: any, n: string) => (m.payload?.headers ?? []).find((h: any) => h.name.toLowerCase() === n.toLowerCase())?.value ?? "";
const fromName = (f: string) => (f.match(/^"?([^"<]+?)"?\s*</)?.[1] ?? f).trim();
const b64 = (s: string) => { try { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch { return ""; } };
function bodyText(p: any): string {
  if (!p) return "";
  if (p.mimeType === "text/plain" && p.body?.data) return b64(p.body.data);
  for (const part of p.parts ?? []) { const t = bodyText(part); if (t) return t; }
  if (p.mimeType === "text/html" && p.body?.data) return b64(p.body.data).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, "").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\n{3,}/g, "\n\n");
  return "";
}
async function gmailList(who: string, q: string, max = 20, only?: string) {
  const accs = await accounts(who, only);
  const out: any[] = [];
  await Promise.all(accs.map(async (a) => {
    const l = await g(a, `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${Math.min(max, 50)}&q=${encodeURIComponent(q)}`);
    const msgs = await Promise.all((l.messages ?? []).map((m: any) => g(a, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=To`)));
    for (const m of msgs) out.push({ id: m.id, thread: m.threadId, account: a.email, from: fromName(hdr(m, "From")), fromEmail: (hdr(m, "From").match(/<([^>]+)>/)?.[1] ?? hdr(m, "From")), to: hdr(m, "To"),
      subject: hdr(m, "Subject"), date: new Date(Number(m.internalDate)).toISOString(), snippet: (m.snippet ?? "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&"), unread: (m.labelIds ?? []).includes("UNREAD"), labels: m.labelIds ?? [] });
  }));
  return out.sort((x, y) => y.date.localeCompare(x.date)).slice(0, max);
}
async function gmailRead(who: string, id: string, only?: string) {
  for (const a of await accounts(who, only)) {
    try {
      const m = await g(a, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`);
      return { id, thread: m.threadId, account: a.email, from: hdr(m, "From"), to: hdr(m, "To"), subject: hdr(m, "Subject"), date: new Date(Number(m.internalDate)).toISOString(),
        messageId: hdr(m, "Message-ID"), text: bodyText(m.payload).slice(0, 20000), snippet: m.snippet, labels: m.labelIds ?? [] };
    } catch (e) { if (accs1(only)) throw e; }
  }
  throw new Oops("Couldn't find that email.");
}
const accs1 = (o?: string) => !!o;
function raw(to: string, subject: string, text: string, from?: string, inReplyTo?: string) {
  const enc = (s: string) => /[^\x20-\x7E]/.test(s) ? `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=` : s;
  const lines = [from ? `From: ${from}` : "", `To: ${to}`, `Subject: ${enc(subject)}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: 8bit",
    inReplyTo ? `In-Reply-To: ${inReplyTo}` : "", inReplyTo ? `References: ${inReplyTo}` : "", "", text].filter((l, i) => l !== "" || i > 5);
  return btoa(unescape(encodeURIComponent(lines.join("\r\n")))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function gmailCompose(who: string, b: any, send: boolean) {
  const [a] = await accounts(who, b.account);
  let inReply = "", thread = b.thread ?? undefined, subject = b.subject ?? "";
  if (b.reply_to) { const o = await gmailRead(who, b.reply_to, a.email); inReply = o.messageId; thread = o.thread; if (!subject) subject = /^re:/i.test(o.subject) ? o.subject : `Re: ${o.subject}`; if (!b.to) b.to = o.from; }
  if (!b.to) throw new Oops("Who should it go to?");
  const message: any = { raw: raw(b.to, subject, b.text ?? "", a.email, inReply) };
  if (thread) message.threadId = thread;
  if (send) { const r = await g(a, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", body: JSON.stringify(message) }); return { sent: true, id: r.id, account: a.email }; }
  const r = await g(a, "https://gmail.googleapis.com/gmail/v1/users/me/drafts", { method: "POST", body: JSON.stringify({ message }) });
  return { draft: true, id: r.id, account: a.email };
}
async function gmailModify(who: string, b: any) {
  const [a] = await accounts(who, b.account);
  const add: string[] = [], remove: string[] = [];
  if (b.archive) remove.push("INBOX");
  if (b.read) remove.push("UNREAD");
  if (b.unread) add.push("UNREAD");
  if (b.star) add.push("STARRED");
  if (b.label) {   // make the label if it doesn't exist yet
    const ls = (await g(a, "https://gmail.googleapis.com/gmail/v1/users/me/labels")).labels ?? [];
    let l = ls.find((x: any) => x.name.toLowerCase() === String(b.label).toLowerCase());
    if (!l) l = await g(a, "https://gmail.googleapis.com/gmail/v1/users/me/labels", { method: "POST", body: JSON.stringify({ name: b.label }) });
    add.push(l.id);
  }
  const ids: string[] = (b.ids ?? [b.id]).filter(Boolean);
  await g(a, "https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify", { method: "POST", body: JSON.stringify({ ids, addLabelIds: add, removeLabelIds: remove }) });
  return { ok: true, count: ids.length };
}

/* ---------------- Calendar ---------------- */
async function calEvents(who: string, from: string, to: string) {
  const accs = await accounts(who).catch(() => []);
  const out: any[] = [];
  await Promise.all(accs.map(async (a: any) => {
    const cals = ((await g(a, "https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader")).items ?? []).filter((c: any) => c.selected !== false);
    await Promise.all(cals.slice(0, 12).map(async (c: any) => {
      const r = await g(a, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(c.id)}/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(from)}&timeMax=${encodeURIComponent(to)}`).catch(() => ({ items: [] }));
      for (const e of r.items ?? []) {
        if (e.status === "cancelled") continue;
        const allDay = !!e.start?.date;
        out.push({ id: e.id, calendar: c.id, calName: c.summaryOverride ?? c.summary, account: a.email, title: e.summary ?? "(busy)", allDay,
          start: allDay ? e.start.date + "T12:00:00" : e.start.dateTime, end: allDay ? null : e.end?.dateTime, where: e.location ?? "", notes: (e.description ?? "").slice(0, 2000),
          link: e.htmlLink, readOnly: !["owner", "writer"].includes(c.accessRole) });
      }
    }));
  }));
  return out.sort((x, y) => String(x.start).localeCompare(String(y.start)));
}
async function calAdd(who: string, b: any) {
  const [a] = await accounts(who, b.account);
  const ev: any = { summary: b.title, description: b.notes ?? "", location: b.where ?? "" };
  if (b.all_day) { const d = String(b.start).slice(0, 10); const e = b.end ? String(b.end).slice(0, 10) : d; const nx = new Date(e + "T12:00:00Z"); nx.setUTCDate(nx.getUTCDate() + 1); ev.start = { date: d }; ev.end = { date: nx.toISOString().slice(0, 10) }; }
  else { ev.start = { dateTime: b.start, timeZone: "America/New_York" }; ev.end = { dateTime: b.end ?? new Date(new Date(b.start).getTime() + 3600e3).toISOString(), timeZone: "America/New_York" }; }
  if (b.reminder_minutes != null) ev.reminders = { useDefault: false, overrides: [{ method: "popup", minutes: Number(b.reminder_minutes) }] };
  const r = await g(a, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(b.calendar ?? "primary")}/events`, { method: "POST", body: JSON.stringify(ev) });
  return { ok: true, id: r.id, link: r.htmlLink, account: a.email };
}
async function calMove(who: string, b: any) {
  const [a] = await accounts(who, b.account);
  const r = await g(a, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(b.calendar ?? "primary")}/events/${encodeURIComponent(b.id)}`, { method: "PATCH",
    body: JSON.stringify({ start: { dateTime: b.start, timeZone: "America/New_York" }, end: { dateTime: b.end, timeZone: "America/New_York" } }) });
  return { ok: true, id: r.id };
}

/* ---------------- Drive + Contacts ---------------- */
async function driveSearch(who: string, q: string) {
  const out: any[] = [];
  for (const a of await accounts(who)) {
    const s = q.replace(/'/g, "\\'");
    const r = await g(a, `https://www.googleapis.com/drive/v3/files?pageSize=15&orderBy=modifiedTime desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)&q=${encodeURIComponent(`trashed=false and (name contains '${s}' or fullText contains '${s}')`)}`);
    for (const f of r.files ?? []) out.push({ ...f, account: a.email });
  }
  return out;
}
async function driveRead(who: string, id: string, only?: string) {
  for (const a of await accounts(who, only)) {
    try {
      const f = await g(a, `https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType,webViewLink`);
      const t = await token(a); let text = "";
      if (f.mimeType.startsWith("application/vnd.google-apps.")) {
        const mt = f.mimeType.endsWith("spreadsheet") ? "text/csv" : "text/plain";
        text = await (await fetch(`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(mt)}`, { headers: { Authorization: `Bearer ${t}` } })).text();
      } else if (/^text\/|json|csv|xml/.test(f.mimeType)) text = await (await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, { headers: { Authorization: `Bearer ${t}` } })).text();
      else text = `(This is a ${f.mimeType} file; open it here: ${f.webViewLink})`;
      return { ...f, account: a.email, text: text.slice(0, 30000) };
    } catch (e) { if (only) throw e; }
  }
  throw new Oops("Couldn't open that file.");
}
async function driveSave(who: string, b: any) {
  const [a] = await accounts(who, b.account);
  const t = await token(a);
  // a "Nota" folder to keep everything Nota makes
  let folder = (await g(a, `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent("name='Nota' and mimeType='application/vnd.google-apps.folder' and trashed=false")}&fields=files(id)`)).files?.[0]?.id;
  if (!folder) folder = (await g(a, "https://www.googleapis.com/drive/v3/files", { method: "POST", body: JSON.stringify({ name: "Nota", mimeType: "application/vnd.google-apps.folder" }) })).id;
  const boundary = "nota" + crypto.randomUUID();
  const meta = { name: b.name ?? "Nota note", parents: [folder], mimeType: "application/vnd.google-apps.document" };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${b.text ?? ""}\r\n--${boundary}--`;
  const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": `multipart/related; boundary=${boundary}` }, body });
  const j = await r.json(); if (!r.ok) throw new Oops(`Google said: ${j.error?.message ?? r.status}`);
  return { ok: true, id: j.id, link: j.webViewLink, account: a.email };
}
async function contactsSearch(who: string, q: string) {
  const out: any[] = [];
  for (const a of await accounts(who)) {
    await g(a, "https://people.googleapis.com/v1/people:searchContacts?query=&readMask=names").catch(() => {});   // warm-up (Google asks for it)
    const r = await g(a, `https://people.googleapis.com/v1/people:searchContacts?pageSize=10&readMask=names,emailAddresses,phoneNumbers,organizations&query=${encodeURIComponent(q)}`).catch(() => ({ results: [] }));
    for (const x of r.results ?? []) { const p = x.person; out.push({ name: p.names?.[0]?.displayName ?? "", email: p.emailAddresses?.[0]?.value ?? "", phone: p.phoneNumbers?.[0]?.value ?? "", org: p.organizations?.[0]?.name ?? "", account: a.email }); }
  }
  return out;
}

/* ---------------- free stuff for Desk ---------------- */
let NEWS: { at: number; v: any } | null = null;
async function news() {
  if (NEWS && Date.now() - NEWS.at < 15 * 60e3) return NEWS.v;
  const xml = await (await fetch("https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en")).text();
  const items = [...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)].slice(0, 10)
    .map((m) => ({ title: m[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'), link: m[2].trim() }));
  let stocks: any[] = [];
  try {
    const csv = await (await fetch("https://stooq.com/q/l/?s=spy.us,qqq.us,dia.us&f=sohlc&h&e=csv")).text();
    stocks = csv.trim().split("\n").slice(1).map((l) => { const [s, o, , , c] = l.split(","); const ch = (Number(c) - Number(o)) / Number(o) * 100; return { sym: s.replace(".US", ""), price: Number(c).toFixed(2), chg: Number.isFinite(ch) ? Math.round(ch * 100) / 100 : 0 }; }).filter((x) => x.price !== "NaN");
  } catch { /* markets are a bonus */ }
  NEWS = { at: Date.now(), v: { items, stocks } };
  return NEWS.v;
}

/* ---------------- Google sign-in ---------------- */
async function googleStart(who: string, back: string) {
  if (!GID || !GSECRET) return { error: "Google isn't set up yet. Do the one-time setup with Moe (Plugs → Google)." };
  const state = crypto.randomUUID().replace(/-/g, "");
  await db.from("nota_oauth_state").delete().lt("created_at", new Date(Date.now() - 3600e3).toISOString());
  await db.from("nota_oauth_state").insert({ state, who, back: BACK_OK.test(back) ? back : "https://community-corner.org/nota/#plugs" });
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({ client_id: GID, redirect_uri: REDIRECT, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent select_account", include_granted_scopes: "true", state }).toString();
  return { url: u.toString() };
}
async function googleCallback(url: URL) {
  const back = (b: string, ok: boolean, why = "") => { const u = new URL(b); u.searchParams.set("google", ok ? "ok" : "error"); if (why) u.searchParams.set("why", why); return Response.redirect(u.toString().replace(/%23/g, "#"), 302); };
  const st = (await db.from("nota_oauth_state").select("*").eq("state", url.searchParams.get("state") ?? "").maybeSingle()).data;
  if (!st) return new Response("That sign-in link expired. Go back to Nota and click Connect again.", { status: 400 });
  await db.from("nota_oauth_state").delete().eq("state", st.state);
  const base = st.back.split("#")[0], hash = st.back.includes("#") ? "#" + st.back.split("#")[1] : "";
  const ret = (ok: boolean, why = "") => { const u = new URL(base); u.searchParams.set("google", ok ? "ok" : "error"); if (why) u.searchParams.set("why", why); return Response.redirect(u.toString() + hash, 302); };
  if (url.searchParams.get("error")) return ret(false, url.searchParams.get("error") ?? "");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: url.searchParams.get("code") ?? "", client_id: GID, client_secret: GSECRET, redirect_uri: REDIRECT, grant_type: "authorization_code" }) });
  const j = await r.json();
  if (!r.ok) return ret(false, j.error ?? "token");
  const info = await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${j.access_token}` } })).json();
  const email = String(info.email ?? "").toLowerCase();
  if (!email) return ret(false, "no email");
  const old = (await db.from("nota_google").select("refresh_token").eq("who", st.who).eq("email", email).maybeSingle()).data;
  await db.from("nota_google").upsert({ who: st.who, email, refresh_token: j.refresh_token ?? old?.refresh_token ?? null, access_token: j.access_token,
    expires_at: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString(), scopes: j.scope, connected_at: new Date().toISOString() });
  void back;
  return ret(true);
}

/* ---------------- the door ---------------- */
export async function run(who: string, b: any) {
  switch (b.action) {
    case "config": return { google: !!(GID && GSECRET), redirect: REDIRECT, computer: !!Deno.env.get("STEEL_API_KEY"), spotify: !!Deno.env.get("SPOTIFY_CLIENT_ID"), canva: !!Deno.env.get("CANVA_CLIENT_ID") };
    case "google_start": return await googleStart(who, String(b.back ?? ""));
    case "google_disconnect": {
      const a = (await db.from("nota_google").select("*").eq("who", who).eq("email", String(b.email ?? "")).maybeSingle()).data;
      if (a?.refresh_token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(a.refresh_token)}`, { method: "POST" }).catch(() => {});
      await db.from("nota_google").delete().eq("who", who).eq("email", String(b.email ?? ""));
      return { ok: true };
    }
    case "gmail_list": return { messages: await gmailList(who, String(b.q ?? "in:inbox"), Number(b.max ?? 20), b.account) };
    case "gmail_read": return await gmailRead(who, String(b.id), b.account);
    case "gmail_draft": return await gmailCompose(who, b, false);
    case "gmail_send": return await gmailCompose(who, b, true);
    case "gmail_modify": return await gmailModify(who, b);
    case "cal_events": return { events: await calEvents(who, String(b.from), String(b.to)) };
    case "cal_add": return await calAdd(who, b);
    case "cal_move": return await calMove(who, b);
    case "drive_search": return { files: await driveSearch(who, String(b.q ?? "")) };
    case "drive_read": return await driveRead(who, String(b.id), b.account);
    case "drive_save": return await driveSave(who, b);
    case "contacts_search": return { people: await contactsSearch(who, String(b.q ?? "")) };
    case "news": return await news();
    default: throw new Oops("Unknown action.");
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  if (req.method === "GET") {
    if (url.searchParams.get("state")) { try { return await googleCallback(url); } catch (e) { return new Response("Sign-in broke: " + (e as Error).message, { status: 500 }); } }
    return new Response("Nota v2 by MBWEBS", { status: 200 });
  }
  try {
    let who = "";
    const auth = req.headers.get("Authorization") ?? "";
    if (auth === `Bearer ${SERVICE}` && req.headers.get("x-nota-who")) who = String(req.headers.get("x-nota-who")).toLowerCase();   // the ai robot, on someone's behalf
    else {
      const user = (await createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } }).auth.getUser()).data.user;
      const email = (user?.email ?? "").toLowerCase();
      if (!email) return json({ error: "Log in first." }, 401);
      const ok = (await db.from("admins").select("email").ilike("email", email).maybeSingle()).data;
      if (!ok) return json({ error: "Admins only." }, 403);
      who = email;
    }
    const b = await req.json().catch(() => ({}));
    return json(await run(who, b));
  } catch (e) {
    return json({ error: e instanceof Oops ? e.message : "Something broke: " + (e as Error).message }, e instanceof Oops ? 400 : 500);
  }
});
