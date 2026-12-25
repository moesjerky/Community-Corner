// NOTA v2 by MBWEBS: the helper robot for the Nota page (/nota/). Admins only (except Google's sign-in redirect).
// Google (Gmail, Calendar, Drive, Contacts) for each admin's own account(s), plus free news + markets for Desk.
// The "ai" robot calls this too (with the server key) so Nota can do your emails and calendar in Talk.
//
// POST { action, ... } with the admin's login (Authorization header). Actions:
//   config, google_start, google_disconnect, gmail_list, gmail_read, gmail_draft, gmail_send, gmail_modify,
//   cal_events, cal_add, cal_move, drive_search, drive_read, drive_save, contacts_search, news, stocks,
//   code_files, code_read, code_search, code_request, code_requests, code_diff, code_accept, code_reject, code_undo,
//   pin_set, pin_status, credits, credits_add, upgrade, and pin_login (no login needed: { pin } -> one-time code)
// GET ?code=&state=  <- Google sends the browser back here after "Allow".
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GITHUB_TOKEN (Moe adds them; until then those show "needs setup").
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
const esc = (x: unknown) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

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
    } catch (e) { if (only) throw e; }   // one account asked for: say why; otherwise try the next account
  }
  throw new Oops("Couldn't find that email.");
}
function raw(to: string, subject: string, text: string, from?: string, inReplyTo?: string) {
  const enc = (s: string) => /[^\x20-\x7E]/.test(s) ? `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=` : s;
  const head = [from ? `From: ${from}` : "", `To: ${to}`, `Subject: ${enc(subject)}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: 8bit",
    inReplyTo ? `In-Reply-To: ${inReplyTo}` : "", inReplyTo ? `References: ${inReplyTo}` : ""].filter(Boolean);
  const msg = head.join("\r\n") + "\r\n\r\n" + String(text ?? "").replace(/\r?\n/g, "\r\n");
  return btoa(unescape(encodeURIComponent(msg))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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
// stock prices (CNBC's public quote feed, no key). Only looks things up; nothing here can trade. Kept 3 minutes so Desk refreshes stay light.
const QUOTE = new Map<string, { at: number; v: any }>();
async function quotes(syms: unknown): Promise<any[]> {
  const want = [...new Set((Array.isArray(syms) ? syms : []).map((s) => String(s).toUpperCase()).filter((s) => /^[A-Z][A-Z.]{0,6}$/.test(s)))].slice(0, 10);
  const need = want.filter((s) => { const q = QUOTE.get(s); return !q || Date.now() - q.at > 180e3; });
  if (need.length) {
    const r = await fetch(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(need.join("|"))}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`, { headers: { "User-Agent": "nota-desk/1.0" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Oops("Stock prices aren't loading right now.");
    const got = (await r.json())?.FormattedQuoteResult?.FormattedQuote ?? [];
    if (QUOTE.size > 500) QUOTE.clear();
    for (const q of Array.isArray(got) ? got : [got]) {
      const chg = /^UNCH$/i.test(q?.change_pct ?? "") ? 0 : parseFloat(String(q?.change_pct ?? "").replace(/[+%,]/g, ""));
      if (q?.code === 0 && q.last && q.symbol) QUOTE.set(q.symbol, { at: Date.now(), v: { sym: q.symbol, name: String(q.name ?? ""), price: String(q.last), chg: Number.isFinite(chg) ? chg : 0 } });
    }
  }
  return want.map((s) => QUOTE.get(s)?.v).filter(Boolean);
}
let NEWS: { at: number; v: any } | null = null;
async function news() {
  if (NEWS && Date.now() - NEWS.at < 15 * 60e3) return NEWS.v;
  const clean = (t: string) => t.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();
  const feed = async (src: string, u: string) => {
    const r = await fetch(u, { signal: AbortSignal.timeout(6000) }); if (!r.ok) return [];
    return [...(await r.text()).matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6).map((m) => ({
      title: clean(m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ""), link: clean(m[1].match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? ""), src })).filter((x) => x.title && /^https?:\/\//.test(x.link));
  };
  // Google News blocks robots, so: NPR and BBC's own feeds, taking turns
  const [a, b] = await Promise.all([feed("NPR", "https://feeds.npr.org/1001/rss.xml").catch(() => []), feed("BBC", "https://feeds.bbci.co.uk/news/world/rss.xml").catch(() => [])]);
  const items: any[] = [];
  for (let i = 0; i < 6; i++) { if (a[i]) items.push(a[i]); if (b[i]) items.push(b[i]); }
  const stocks = await quotes(["SPY", "QQQ", "DIA"]).catch(() => []);   // markets are a bonus
  if (items.length) NEWS = { at: Date.now(), v: { items, stocks } };   // never remember an empty list
  return { items, stocks };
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
  return ret(true);
}

/* ---------------- code powers: read the site's code, propose changes as GitHub pull requests ----------------
   Nota never pushes to main by itself. It makes a request (branch + pull request) and a person's Accept merges it.
   The owner can Accept anything. Other admins can Accept, Reject and Undo their OWN requests, and only when every file is
   something readers see (SAFE below). Logins, admin, Nota, the robots and the build tools always need the owner.
   Reading works without a key (the repo is public). Making requests needs GITHUB_TOKEN (fine-grained, this repo only,
   Contents + Pull requests: read/write). Requests are listed in settings key "nota_code". */
const REPO = "moesjerky/Community-Corner";
const GHT = Deno.env.get("GITHUB_TOKEN") ?? "";
const SKIP = /^(i\/|issues\/|search\.json$|.*\.(png|jpe?g|gif|webp|pdf|ico|woff2?|ttf|mp3|mp4|zip)$)/i;
async function gh(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.github.com${path}`, { ...init, headers: { Accept: "application/vnd.github+json", "User-Agent": "nota-mbwebs", ...(GHT ? { Authorization: `Bearer ${GHT}` } : {}), ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) } });
  if (r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Oops(`GitHub said: ${j.message ?? r.status}`);
  return j;
}
let HEAD: { at: number; sha: string; tree: any[] } | null = null;
async function head(fresh = false) {
  if (!fresh && HEAD && Date.now() - HEAD.at < 60e3) return HEAD;
  const br = await gh(`/repos/${REPO}/branches/main`);
  const t = await gh(`/repos/${REPO}/git/trees/${br.commit.sha}?recursive=1`);
  HEAD = { at: Date.now(), sha: br.commit.sha, tree: (t.tree ?? []).filter((x: any) => x.type === "blob") };
  return HEAD;
}
const FILES = new Map<string, string>();   // blob sha -> text
async function rawAt(sha: string, path: string): Promise<string | null> {
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Oops(`Couldn't read ${path} (${r.status}).`);
  return await r.text();
}
async function bytesAt(sha: string, path: string): Promise<Uint8Array | null> {
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Oops(`Couldn't read ${path} (${r.status}).`);
  return new Uint8Array(await r.arrayBuffer());
}
async function readFile(path: string) {
  const h = await head();
  const f = h.tree.find((x: any) => x.path === path);
  if (!f) throw new Oops(`No file called ${path}. Use code_files to see what's there.`);
  if (FILES.has(f.sha)) return { text: FILES.get(f.sha)!, blob: f.sha };
  const t = await rawAt(h.sha, path) ?? "";
  FILES.set(f.sha, t);
  return { text: t, blob: f.sha };
}
async function codeFiles(prefix = "") {
  const h = await head();
  const list = h.tree.filter((x: any) => x.path.startsWith(prefix) && (prefix || !SKIP.test(x.path)));
  return { count: list.length, files: list.slice(0, 400).map((x: any) => `${x.path} (${Math.round(x.size / 1024 * 10) / 10}KB)`), note: prefix ? undefined : "Hidden: i/ and issues/ (one folder per issue), search.json, pictures. Pass a prefix to see them." };
}
async function codeRead(path: string, from = 1, to?: number) {
  const { text } = await readFile(path);
  const lines = text.split("\n");
  const a = Math.max(1, from), b = Math.min(lines.length, to ?? a + 249);
  let out = "", i = a;
  for (; i <= b; i++) { const l = `${i}\t${lines[i - 1]}\n`; if (out.length + l.length > 30000) break; out += l; }
  return { path, lines: lines.length, showing: `${a}-${i - 1}`, text: out };
}
async function codeSearch(q: string, path?: string) {
  const h = await head();
  const files = path ? [path] : h.tree.filter((x: any) => !SKIP.test(x.path) && x.size < 400000).map((x: any) => x.path);
  const needle = q.toLowerCase(), hits: string[] = [];
  await Promise.all(files.map(async (p: string) => {
    try {
      const { text } = await readFile(p);
      text.split("\n").forEach((l, k) => { if (hits.length < 80 && l.toLowerCase().includes(needle)) hits.push(`${p}:${k + 1}: ${l.trim().slice(0, 240)}`); });
    } catch { /* skip */ }
  }));
  return { q, matches: hits.sort(), more: hits.length >= 80 ? "Stopped at 80 matches; search something more exact." : undefined };
}
const jsOk = (path: string, src: string) => {   // quick syntax check for plain scripts
  if (!/\.js$/.test(path) || /^\s*(import|export)\s/m.test(src)) return "";
  try { new Function(src); return ""; } catch (e) { return `${path} has a JavaScript error after the change: ${(e as Error).message}`; }
};
/* Everything Nota needs to write a new page, in one small read: the building blocks and what the site already says. */
async function pageKit() {
  const { text } = await readFile("index.html");
  const facts: string[] = [];
  for (const v of ["about", "subscribe", "submit", "advertise", "contact"]) {
    const a = text.indexOf(`id="v-${v}"`); if (a < 0) continue;
    const t = text.slice(a, text.indexOf("</section>", a)).replace(/^[^>]*>/, "").replace(/<(script|style|select)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    facts.push(`#${v}: ${t.slice(0, 1500)}`);
  }
  const over = (await getSet("site")) as any;   // words the admin changed in Settings win over what's in the code
  const said = over && typeof over === "object" ? Object.entries(over).filter(([, x]) => typeof x === "string" && x && (x as string).length < 900).map(([k, x]) => `${k}: ${x}`) : [];
  const h = await head();
  return {
    how: 'Make it with ONE code_request: edits: [{path:"<short-name>/index.html", page:{title, kicker, description, body}}]. The robot adds the header, fonts, colors and footer. body is only the middle: no h1, no <style>, no inline colors.',
    blocks: {
      intro: '<p class="lead">One or two plain sentences.</p>', heading: "<h2>…</h2><h3>…</h3><p>…</p>",
      question: '<details class="qa"><summary>Question?</summary><p>Answer.</p></details>  (add open to the first one)',
      numbers: '<ul class="facts"><li><b>1,000+</b> readers every week</li></ul>', steps: '<ol class="steps"><li><span>Do this.</span></li></ol>',
      buttons: '<a class="btn" href="../#subscribe">Subscribe</a> <a class="btn alt" href="../#contact">Contact us</a>', note: '<div class="box"><h3>…</h3><p>…</p></div>',
      photo: '<img class="photo" src="../img/x.jpg" alt="what it shows">', two_columns: '<div class="split"><div>…</div><div>…</div></div>', hebrew: '<span class="he" lang="he">…</span>',
    },
    links: "Parts of the main site: ../#home ../#past ../#columns ../#fun ../#zmanim ../#sponsors ../#search ../#about ../#contact ../#subscribe ../#advertise ../#submit. One issue: ../i/260/",
    writing: "Short, plain sentences. No hype words, no emojis. Only facts from here, from the database, or from what they told you. If a fact is missing, leave it out and say so.",
    taken: [...new Set(h.tree.map((x: any) => x.path.split("/")[0]))].filter((x: any) => !x.includes(".")),
    facts, changed_in_settings: said,
  };
}
/* Self-check before a request is made. "stop" = Nota has to fix it first. "warn" = Moe sees it next to Accept.
   Only things this change caused are reported, not problems the page already had. */
function selfCheck(byPath: Map<string, any>, tree: any[]) {
  const stop: string[] = [], warn: string[] = [], good: string[] = [];
  const have = new Set<string>(tree.map((x: any) => x.path));
  for (const [p, f] of byPath) { if (f.text === null) have.delete(p); else have.add(p); }
  const exists = (p: string) => have.has(p) || have.has((p ? p.replace(/\/$/, "") + "/" : "") + "index.html");
  const refs = (page: string, t: string) => {
    const out = new Set<string>();
    for (const m of t.replace(/<script[\s\S]*?<\/script>/gi, (s) => s.slice(0, s.indexOf(">") + 1)).replace(/<!--[\s\S]*?-->/g, "").matchAll(/\s(?:src|href)="([^"]+)"/gi)) {
      const u = m[1].split(/[?#]/)[0];
      if (!u || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(u) || /[${}<>+]/.test(u)) continue;
      try { out.add(decodeURIComponent(new URL(u, "https://x.test/" + page).pathname.slice(1))); } catch { /* odd link */ }
    }
    return out;
  };
  const scripts = (t: string) => [...t.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/\bsrc=|\btype="(?!text\/javascript)/i.test(m[1])).map((m) => m[2]);
  const badJs = (t: string) => { for (const s of scripts(t)) { try { new Function(`return async()=>{${s}\n}`); } catch (e) { return (e as Error).message; } } return ""; };
  const open = (t: string, tag: string) => (t.match(new RegExp(`<${tag}\\b`, "gi")) ?? []).length - (t.match(new RegExp(`</${tag}>`, "gi")) ?? []).length;
  let pages = 0;
  for (const [p, f] of byPath) {
    if (f.bin) { good.push(`Picture ${p}: ${Math.round(f.bin.length * 0.75 / 1024)} KB`); continue; }
    if (/^(CNAME|config\.js|admin\/|nota\/|supabase\/|\.github\/)/.test(p)) warn.push(`${p} runs the site or the admin, so look at this one closely.`);
    if (f.text === null) { warn.push(`Deletes ${p}.`); continue; }
    if (/service_role|\bsk-[A-Za-z0-9_-]{20,}|\bre_[A-Za-z0-9]{16,}|github_pat_/.test(f.text) && !/service_role|\bsk-[A-Za-z0-9_-]{20,}|\bre_[A-Za-z0-9]{16,}|github_pat_/.test(f.old ?? "")) stop.push(`${p} would put a secret key on the public site.`);
    if (f.old && f.old.length > 2000 && f.text.length < f.old.length * 0.5) warn.push(`${p} loses more than half of what was in it.`);
    if (!/\.html?$/i.test(p)) continue;
    pages++;
    const e = badJs(f.text); if (e && !(f.old && badJs(f.old))) stop.push(`${p} has a broken script after the change: ${e}`);
    const was = f.old ? refs(p, f.old) : new Set<string>();
    for (const r of refs(p, f.text)) if (!was.has(r) && !exists(r)) stop.push(`${p} points to "${r}", and that file doesn't exist.`);
    for (const tag of ["div", "section", "table", "ul"]) if (open(f.text, tag) !== (f.old ? open(f.old, tag) : 0)) warn.push(`${p} might have an unclosed <${tag}>.`);
    if (f.old === null) {
      if (!/<title>[^<]+<\/title>/i.test(f.text)) stop.push(`${p} is a new page with no <title>.`);
      if (!/name="viewport"/i.test(f.text)) stop.push(`${p} is a new page with no viewport tag, so it would look tiny on phones.`);
    }
  }
  if (pages && !stop.length) good.push("Scripts, links and pictures all check out.");
  return { stop, warn, good };
}
async function codeList() { return ((await db.from("settings").select("value").eq("key", "nota_code").maybeSingle()).data?.value?.list ?? []) as any[]; }
async function codeSave(list: any[]) { await db.from("settings").upsert({ key: "nota_code", value: { list: list.slice(-200) } }); }
async function isOwner(who: string) { return !!(await db.from("admins").select("owner").ilike("email", who).maybeSingle()).data?.owner; }
// what an admin who isn't the owner can put live: pages, styles, pictures and fonts, outside the folders that run things (a list of what's allowed, so anything new is locked by default)
const SAFE = /^(?!(?:admin|nota|supabase|writers|tools)\/)(?:(?:index|unsubscribe)\.html|[a-z0-9][a-z0-9_-]*\/.+\.(?:html?|css|png|jpe?g|webp|gif|svg|woff2?|ttf))$/i;
const needsOwner = (paths: string[]) => [...new Set(paths)].filter((p) => !SAFE.test(p));
const prPaths = (f: any[]) => [...f.flatMap((x: any) => [x.filename, x.previous_filename].filter(Boolean)), ...(f.length >= 100 ? ["(more than 100 files)"] : [])];
async function codeRequest(who: string, b: any) {
  const edits: any[] = Array.isArray(b.edits) ? b.edits : [];
  if (!edits.length) throw new Oops("No changes in the request.");
  if (!GHT) throw new Oops("Code requests need setup: Moe adds a GITHUB_TOKEN in Supabase (Plugs > Code changes). Show the change in chat for now.");
  const h = await head(true);
  // 1) work out every file's new text first; if anything doesn't fit, nothing is touched
  const byPath = new Map<string, { old: string | null; blob?: string; text: string | null }>();
  for (const e of edits) {
    const path = String(e.path ?? "").replace(/^\/+/, "");
    if (!path || path.includes("..")) throw new Oops(`Bad path: ${e.path}`);
    if (!byPath.has(path)) {
      const f = h.tree.find((x: any) => x.path === path);
      const old = f ? (await readFile(path)).text : null;
      byPath.set(path, { old, blob: f?.sha, text: old });
    }
    const cur = byPath.get(path)!;
    if (e.delete) { if (cur.old === null) throw new Oops(`${path} doesn't exist.`); cur.text = null; continue; }
    if (typeof e.base64 === "string") {   // a picture (sponsor ad, photo) from the chat
      if (!/\.(jpe?g|png|webp|gif|svg)$/i.test(path)) throw new Oops(`${path}: pictures need a .jpg, .png, .webp or .gif name.`);
      if (e.base64.length > 4_000_000) throw new Oops("That picture is too big (over about 3 MB).");
      (cur as any).bin = e.base64.replace(/^data:[^,]+,/, ""); cur.text = "\u0000picture"; continue;
    }
    if (e.page && typeof e.page === "object") {   // a new page: the robot fills pages/template.html, Nota only writes the middle
      const slug = path.replace(/\/?(index\.html)?$/, "");
      if (!/^[a-z0-9-]{2,24}$/.test(slug) || !/\/index\.html$/.test(path)) throw new Oops(`New pages go in their own folder with a short name, like "faq/index.html" (got "${path}").`);
      if (cur.old !== null || h.tree.some((x: any) => x.path.startsWith(slug + "/"))) throw new Oops(`There's already something at /${slug}/. Pick another name, or edit that page.`);
      const P = e.page, body = String(P.body ?? "").trim();
      if (!P.title || !body) throw new Oops("A new page needs a title and a body.");
      if (/<(html|head|body|main|h1)\b/i.test(body)) throw new Oops("page.body is only the middle of the page: no html, head, body, main or h1 tags (the template has those).");
      const fill: Record<string, string> = { TITLE: esc(P.title), DESC: esc(P.description || P.title), KICKER: esc(P.kicker || "Community Corner"), SLUG: slug, BODY: body };
      cur.text = (await readFile("pages/template.html")).text.replace(/\{\{([A-Z]+)\}\}/g, (m, k) => fill[k] ?? m); continue;
    }
    if (typeof e.content === "string") { cur.text = e.content; continue; }
    if (cur.text === null) throw new Oops(`${path} doesn't exist; give the whole file as content to make it.`);
    const find = String(e.find ?? ""), n = find ? cur.text.split(find).length - 1 : 0;
    if (n !== 1) throw new Oops(`In ${path}, the "find" text shows up ${n} times (must be exactly once). Read the file again and use a longer, exact piece.`);
    cur.text = cur.text.replace(find, () => String(e.replace ?? ""));
  }
  for (const [p, f] of byPath) { const bad = f.text !== null && !(f as any).bin && jsOk(p, f.text); if (bad) throw new Oops(bad); }
  const chk = selfCheck(byPath, h.tree);
  if (chk.stop.length) throw new Oops(`Self-check stopped this, nothing was sent. Fix it and try again:\n- ${chk.stop.slice(0, 12).join("\n- ")}`);
  // 2) branch + commits + pull request
  const slug = String(b.title ?? "change").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "");
  const branch = `nota/${Date.now().toString(36)}-${slug || "change"}`;
  await gh(`/repos/${REPO}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: h.sha }) });
  const b64 = (t: string) => { const u = new TextEncoder().encode(t); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const files: any[] = [];
  for (const [p, f] of byPath) {
    if (f.text === f.old) continue;
    if (f.text === null) await gh(`/repos/${REPO}/contents/${p}`, { method: "DELETE", body: JSON.stringify({ message: `Nota: delete ${p}`, sha: f.blob, branch }) });
    else await gh(`/repos/${REPO}/contents/${p}`, { method: "PUT", body: JSON.stringify({ message: `Nota: ${b.title ?? "change"} (${p})`, content: (f as any).bin ?? b64(f.text), branch, ...(f.blob ? { sha: f.blob } : {}) }) });
    files.push({ path: p, kind: f.text === null ? "deleted" : f.old === null ? "new" : "changed" });
  }
  if (!files.length) { await gh(`/repos/${REPO}/git/refs/heads/${branch}`, { method: "DELETE" }).catch(() => {}); throw new Oops("Those edits don't change anything."); }
  const pr = await gh(`/repos/${REPO}/pulls`, { method: "POST", body: JSON.stringify({ title: `Nota: ${b.title ?? "change"}`, head: branch, base: "main",
    body: `${b.why ?? ""}\n\nMade by Nota. It only goes live when someone clicks Accept in Nota > Requests.` }) });
  const locked = (await isOwner(who)) ? [] : needsOwner(files.map((f) => f.path));
  const list = await codeList();
  const id = (list.reduce((m, x) => Math.max(m, x.id), 0) || 0) + 1;
  const row = { id, who, title: String(b.title ?? "Change"), why: String(b.why ?? ""), branch, pr: pr.number, url: pr.html_url, status: "open", files, checks: { warn: chk.warn, good: chk.good }, created_at: new Date().toISOString() };
  list.push(row); await codeSave(list);
  return { ok: true, request: id, pr: pr.html_url, files, checks: row.checks, note: locked.length ? `Nothing is live yet. Moe has to Accept this one, because it changes ${locked.join(", ")}.` : "Nothing is live yet. They can look at the preview and click Accept themselves in Nota > Requests." };
}
async function codeDiff(who: string, id: number) {
  const r = (await codeList()).find((x) => x.id === id); if (!r) throw new Oops("No request with that number.");
  const f = await gh(`/repos/${REPO}/pulls/${r.pr}/files?per_page=100`);
  const owner = await isOwner(who), mine = r.who === who, locked = needsOwner(prPaths(f ?? []));
  return { ...r, can: { accept: owner || (mine && !locked.length), reject: owner || mine, undo: owner || (mine && !locked.length) }, locked, diff: (f ?? []).map((x: any) => ({ path: x.filename, status: x.status, add: x.additions, del: x.deletions, patch: String(x.patch ?? "(too big to show; open it on GitHub)").slice(0, 20000) })) };
}
async function codeDecide(who: string, id: number, what: string) {
  if (!GHT) throw new Oops("Needs the GITHUB_TOKEN setup first.");
  const list = await codeList(), r = list.find((x) => x.id === id);
  if (!r) throw new Oops("No request with that number.");
  const owner = await isOwner(who);
  if (!owner && r.who !== who) throw new Oops("Only Moe can decide on someone else's request.");
  const tip = what === "accept" ? (await gh(`/repos/${REPO}/pulls/${r.pr}`)).head?.sha : undefined;   // merge exactly the version we're about to check
  if (!owner && what !== "reject") {   // check the real files on GitHub, not our own notes about them
    const locked = needsOwner(prPaths(await gh(`/repos/${REPO}/pulls/${r.pr}/files?per_page=100`)));
    if (locked.length) throw new Oops(`Moe has to do this one, because it changes ${locked.slice(0, 5).join(", ")}.`);
  }
  if (what === "accept") {
    if (r.status !== "open") throw new Oops(`That request is already ${r.status}.`);
    const m = await gh(`/repos/${REPO}/pulls/${r.pr}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "squash", commit_title: `Nota #${id}: ${r.title}`, sha: tip }) });
    r.status = "merged"; r.merge_sha = m.sha;
    await gh(`/repos/${REPO}/git/refs/heads/${r.branch}`, { method: "DELETE" }).catch(() => {});
  } else if (what === "reject") {
    if (r.status !== "open") throw new Oops(`That request is already ${r.status}.`);
    await gh(`/repos/${REPO}/pulls/${r.pr}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
    await gh(`/repos/${REPO}/git/refs/heads/${r.branch}`, { method: "DELETE" }).catch(() => {});
    r.status = "closed";
  } else if (what === "undo") {
    if (r.status !== "merged" || !r.merge_sha) throw new Oops("Only accepted changes can be undone.");
    const c = await gh(`/repos/${REPO}/commits/${r.merge_sha}`);
    const parent = c.parents?.[0]?.sha; if (!parent) throw new Oops("Couldn't find the old version.");
    const h = await head(true);
    // if a file was changed again after this went live, putting the old one back would erase the newer work
    const newer = (c.files ?? []).filter((f: any) => { const now = h.tree.find((x: any) => x.path === f.filename); return f.status === "removed" ? !!now : now?.sha !== f.sha; }).map((f: any) => f.filename);
    if (newer.length) throw new Oops(`${newer.slice(0, 3).join(", ")} changed again after this went live, so Undo would erase the newer work. Ask Nota to change it back instead.`);
    for (const f of c.files ?? []) {
      const p = f.filename, now = h.tree.find((x: any) => x.path === p), old = await bytesAt(parent, p);   // bytes, not text, so pictures survive
      if (old === null) { if (now) await gh(`/repos/${REPO}/contents/${p}`, { method: "DELETE", body: JSON.stringify({ message: `Undo Nota #${id}`, sha: now.sha, branch: "main" }) }); }
      else { const u = old; let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
        await gh(`/repos/${REPO}/contents/${p}`, { method: "PUT", body: JSON.stringify({ message: `Undo Nota #${id}: ${r.title}`, content: btoa(s), branch: "main", ...(now ? { sha: now.sha } : {}) }) }); }
    }
    r.status = "undone"; HEAD = null;
  } else throw new Oops("Unknown choice.");
  r.decided_at = new Date().toISOString(); r.decided_by = who;
  await codeSave(list);
  return { ok: true, request: r };
}

/* ---------------- PIN login ----------------
   Each admin can have a 4-digit PIN. Saved as HMAC(server key, email:pin) in settings "nota_pins", so nobody can
   work a PIN out from the database. Wrong tries: 5 per address then 15 min lock, and 30 wrong in an hour pauses PIN login
   for everyone. A right PIN returns a one-time login code the page trades for a normal session (so it remembers you). */
const te = new TextEncoder();
async function pinHash(email: string, pin: string) {
  const k = await crypto.subtle.importKey("raw", te.encode(SERVICE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, te.encode("nota-pin:" + email.toLowerCase() + ":" + pin));
  return [...new Uint8Array(s)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function getSet(key: string) { return (await db.from("settings").select("value").eq("key", key).maybeSingle()).data?.value; }
async function putSet(key: string, value: unknown) { await db.from("settings").upsert({ key, value }); }
type Pin = { email: string; hash: string; set_at: string };
async function pinList(): Promise<Pin[]> { return ((await getSet("nota_pins")) as any)?.list ?? []; }

async function pinLogin(req: Request, pin: string) {
  pin = String(pin ?? "").trim();
  if (!/^\d{4}$/.test(pin)) throw new Oops("Type your 4-digit PIN.");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  const now = Date.now();
  const T: any = (await getSet("nota_pin_tries")) ?? {};
  T.ips = Object.fromEntries(Object.entries(T.ips ?? {}).filter(([, v]: any) => v.until > now || now - (v.last ?? 0) < 3600e3));
  T.all = (T.all ?? []).filter((t: number) => now - t < 3600e3);
  const me = T.ips[ip] ?? { n: 0, until: 0, last: 0 };
  if (me.until > now) throw new Oops(`Too many wrong tries. Try again in ${Math.ceil((me.until - now) / 60000)} min.`);
  if (T.all.length >= 30) throw new Oops("PIN login is paused for a bit (too many wrong tries). Use email, or try later.");
  let hit: Pin | null = null;
  for (const p of await pinList()) if (p.hash === await pinHash(p.email, pin)) { hit = p; break; }
  if (!hit) {
    me.n = (me.n ?? 0) + 1; me.last = now;
    if (me.n >= 5) { me.until = now + 15 * 60e3; me.n = 0; }
    T.ips[ip] = me; T.all.push(now);
    await putSet("nota_pin_tries", T);
    throw new Oops(me.until > now ? "Wrong PIN. Locked for 15 minutes." : `Wrong PIN. ${5 - me.n} ${5 - me.n === 1 ? "try" : "tries"} left.`);
  }
  if (T.ips[ip]) { delete T.ips[ip]; await putSet("nota_pin_tries", T); }
  const still = (await db.from("admins").select("email").ilike("email", hit.email).maybeSingle()).data;
  if (!still) throw new Oops("That PIN's account isn't an admin anymore.");
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email: hit.email });
  if (error || !data?.properties?.hashed_token) throw new Oops("Couldn't log you in: " + (error?.message ?? "no code"));
  return { email: hit.email, token_hash: data.properties.hashed_token };
}
async function pinSet(who: string, b: any) {
  const owner = await isOwner(who);
  const email = String(b.email ?? who).toLowerCase().trim();
  if (email !== who && !owner) throw new Oops("Only Moe can set other people's PINs.");
  if (!(await db.from("admins").select("email").ilike("email", email).maybeSingle()).data) throw new Oops("That email isn't an admin.");
  const list = (await pinList()).filter((p) => p.email !== email);
  if (b.clear) { await putSet("nota_pins", { list }); return { ok: true, cleared: email }; }
  const pin = String(b.pin ?? "").trim();
  if (!/^\d{4}$/.test(pin)) throw new Oops("A PIN is 4 numbers.");
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) throw new Oops("Too easy to guess. Pick another PIN.");
  for (const p of list) if (p.hash === await pinHash(p.email, pin)) throw new Oops("Someone else already has that PIN. Pick another.");
  list.push({ email, hash: await pinHash(email, pin), set_at: new Date().toISOString() });
  await putSet("nota_pins", { list });
  return { ok: true, email };
}
async function pinStatus(who: string) {
  const owner = await isOwner(who);
  const pins = await pinList();
  const admins = owner ? ((await db.from("admins").select("email,owner")).data ?? []) : [{ email: who }];
  return { owner, people: admins.map((a: any) => ({ email: String(a.email).toLowerCase(), has: pins.some((p) => p.email === String(a.email).toLowerCase()) })) };
}

/* ---------------- credits ----------------
   settings "nota_credits" = {people: {email: {granted, used}}, asks: [...], log: [...]}. 1 credit = 1 cent of AI.
   Moe starts with 100, other admins 400. Upgrade = $5/$10/$20 top-ups at cost (100 credits per $1): clicking one emails Moe,
   he invoices by Square, then taps Add in Nota. */
const PACKS = [5, 10, 20];
async function creditsAll() { const v: any = (await getSet("nota_credits")) ?? {}; v.people = v.people ?? {}; v.asks = v.asks ?? []; v.log = v.log ?? []; return v; }
const startFor = async (email: string) => ((await isOwner(email)) ? 100 : 400);
async function creditsStatus(who: string) {
  const C = await creditsAll(); const owner = await isOwner(who);
  const me = C.people[who] ?? { granted: await startFor(who), used: 0 };
  const out: any = { left: Math.max(0, Math.round(me.granted - me.used)), granted: me.granted, used: Math.round(me.used), packs: PACKS, owner };
  if (owner) {
    const admins = (await db.from("admins").select("email")).data ?? [];
    out.people = await Promise.all(admins.map(async (a: any) => { const e = String(a.email).toLowerCase(); const p = C.people[e] ?? { granted: await startFor(e), used: 0 }; return { email: e, left: Math.max(0, Math.round(p.granted - p.used)), granted: p.granted }; }));
    out.asks = C.asks.filter((x: any) => !x.done).slice(-20);
  }
  return out;
}
async function creditsAdd(who: string, b: any) {
  if (!(await isOwner(who))) throw new Oops("Only Moe can add credits.");
  const email = String(b.email ?? "").toLowerCase(); const n = Math.round(Number(b.credits));
  if (!email || !(n > 0 && n <= 100000)) throw new Oops("Pick who and how many credits.");
  const C = await creditsAll();
  const p = C.people[email] ?? { granted: await startFor(email), used: 0 };
  p.granted = Number(p.granted) + n; C.people[email] = p;
  C.log.push({ at: new Date().toISOString(), by: who, email, credits: n, note: String(b.note ?? "").slice(0, 120) }); C.log = C.log.slice(-200);
  if (b.ask) C.asks = C.asks.map((x: any) => (x.id === b.ask ? { ...x, done: true, done_at: new Date().toISOString() } : x));
  await putSet("nota_credits", C);
  return { ok: true, email, left: Math.round(p.granted - p.used) };
}
async function upgradeAsk(who: string, b: any) {
  const usd = Number(b.usd);
  if (!PACKS.includes(usd)) throw new Oops("Pick $5, $10 or $20.");
  const C = await creditsAll();
  if (C.asks.some((x: any) => x.who === who && !x.done && Date.now() - new Date(x.at).getTime() < 10 * 60e3)) throw new Oops("Moe already got your request. He'll send you an invoice.");
  const id = Date.now().toString(36);
  C.asks.push({ id, who, usd, credits: usd * 100, at: new Date().toISOString() }); C.asks = C.asks.slice(-100);
  await putSet("nota_credits", C);
  const key = Deno.env.get("RESEND_API_KEY");
  const to = ((await db.from("admins").select("email").eq("owner", true)).data ?? []).map((a: any) => String(a.email));   // the owner's email lives in the admins list, not in the code
  if (key && to.length) await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "Nota <news@community-corner.org>", to, subject: `Nota: ${who} wants $${usd} of credits`,
      html: `<div style="background:#0E1116;padding:28px;font-family:Arial,sans-serif;color:#F5F7FA"><div style="font-size:13px;letter-spacing:2px;color:#C6F432;font-weight:bold">NOTA UPGRADE</div>
        <div style="font-size:56px;font-weight:900;line-height:1;margin:10px 0 6px;color:#C6F432">$${usd}</div><div style="font-size:18px;margin-bottom:18px">${esc(who)} wants ${(usd * 100).toLocaleString()} credits.</div>
        <div style="font-size:15px;color:#A9B2BE;line-height:1.5">1. Send them a Square invoice for $${usd}.<br>2. When it's paid, open Nota → Plugs → Credits and tap <b>Add</b> on their request.</div>
        <a href="https://community-corner.org/nota/#plugs" style="display:inline-block;margin-top:20px;background:#C6F432;color:#0E1116;font-weight:bold;padding:12px 20px;text-decoration:none">Open Nota</a></div>` }) }).catch(() => {});
  return { ok: true };
}

/* ---------------- the door ---------------- */
export async function run(who: string, b: any) {
  switch (b.action) {
    case "config": return { google: !!(GID && GSECRET), redirect: REDIRECT, computer: !!Deno.env.get("STEEL_API_KEY"), spotify: !!Deno.env.get("SPOTIFY_CLIENT_ID"), canva: !!Deno.env.get("CANVA_CLIENT_ID"), code: !!GHT };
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
    case "stocks": return { stocks: await quotes(b.syms) };
    case "code_files": return await codeFiles(String(b.prefix ?? ""));
    case "code_read": return await codeRead(String(b.path ?? ""), Number(b.from ?? 1), b.to ? Number(b.to) : undefined);
    case "code_search": return await codeSearch(String(b.q ?? ""), b.path ? String(b.path) : undefined);
    case "page_kit": return await pageKit();
    case "code_request": return await codeRequest(who, b);
    case "code_requests": return { list: (await codeList()).slice().reverse(), owner: await isOwner(who), ready: !!GHT };
    case "code_diff": return await codeDiff(who, Number(b.id));
    case "code_accept": return await codeDecide(who, Number(b.id), "accept");
    case "code_reject": return await codeDecide(who, Number(b.id), "reject");
    case "code_undo": return await codeDecide(who, Number(b.id), "undo");
    case "pin_set": return await pinSet(who, b);
    case "pin_status": return await pinStatus(who);
    case "credits": return await creditsStatus(who);
    case "credits_add": return await creditsAdd(who, b);
    case "upgrade": return await upgradeAsk(who, b);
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
    const b = await req.json().catch(() => ({}));
    if (b.action === "pin_login") return json(await pinLogin(req, b.pin));   // the only thing you can do without a login
    let who = "";
    const auth = req.headers.get("Authorization") ?? "";
    if (auth === `Bearer ${SERVICE}` && req.headers.get("x-nota-who")) who = String(req.headers.get("x-nota-who")).toLowerCase();   // the ai robot, on someone's behalf
    else {
      const user = (await createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } }).auth.getUser()).data.user;
      const email = (user?.email ?? "").toLowerCase();
      if (!email) return json({ error: "Log in first." }, 401);
      const ok = (await db.from("admins").select("email").ilike("email", email).maybeSingle()).data;
      if (!ok) return json({ error: "Admins only." }, 403);
      // LOCKED for everyone but the owner until the owner opens it (same rule as the page and the ai robot; settings key nota_open)
      if (!(await isOwner(email)) && ((await getSet("nota_open")) as any)?.on !== true) return json({ error: "Nota is still being built. Moe will open it up soon." }, 403);
      who = email;
    }
    return json(await run(who, b));
  } catch (e) {
    return json({ error: e instanceof Oops ? e.message : "Something broke: " + (e as Error).message }, e instanceof Oops ? 400 : 500);
  }
});
