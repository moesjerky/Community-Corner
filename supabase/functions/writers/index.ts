// Writers Corner robot. The writer page (/writers/) and the editors page (/writers/editors/) talk to this;
// nobody there touches the database directly. Writers and editors each log in with a 4-digit PIN.
//
// Writers:  login {pin} · submit (form: pin, body, file, photo; again = edit, until the deadline) · chat {pin, room:'me'|'group', after} · say (form or json: pin, room, body, photo) · push {pin, sub}
// Editors:  elogin {pin} · echat · esay · due {pin, due, writer?} · words {pin, words} · pin {pin, id} (pin a group message, 0 = unpin) · done {pin, id, done} · epush
// Only editors can post in the group room. Writers see "Got it" once an editor has opened the Editors page after they sent in.
// Writers also: skip {pin, on} (skip this week); login includes a leaderboard. Editors also: final {pin, id, final} (how it'll run) · note {pin, id, body} (private editor note).
// Timer:    remind {} (every hour): email + phone pop-up to writers whose deadline is under 24 hours away and who haven't sent in or skipped (once per issue);
//           and when a new issue comes out, a pop-up to every writer (once per issue)
//
// Secrets: RESEND_API_KEY (email), VAPID_PRIVATE_KEY (phone pop-ups; without it, pop-ups are just skipped).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const TEAM = ["moshbeils@gmail.com", "submissions@ourcommunitycorner.com"];
const FROM = "Community Corner <news@community-corner.org>";
const SITE = "https://community-corner.org";
const VAPID_PUBLIC = "BJU_F1EMGnb-PZrWGJlnuVdUBbxK4OQe-z3FqO9DjzpoPBLK_67m5FCa-8Cm7peVANkspu7Cya6S4qR5Qjhw12k";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const MAX = 15 * 1024 * 1024; // 15 MB per file
// any file a writer might use, except ones that could run code when opened
const ANYFILE = /^(?!.*\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jar|sh|app|dmg|apk|html?|svg|xhtml|php)$).+\.[a-z0-9]{1,8}$/i;
type DB = ReturnType<typeof createClient>;

// ---------- email ----------
async function mail(key: string, to: string[], subject: string, html: string, replyTo?: string) {
  if (!key || !to.length) return;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, subject, html, ...(replyTo && /@/.test(replyTo) ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) throw new Error(`Resend: ${await r.text()}`);
  await new Promise((ok) => setTimeout(ok, 600));
}
const frame = (label: string, body: string, btn?: { text: string; href: string }) => `<!doctype html><html><body style="margin:0;background:#EDE5D0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDE5D0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:#0B1F3A;padding:22px 26px;border-bottom:5px solid #F6E58D"><table role="presentation" width="100%"><tr>
<td><img src="${SITE}/img/cc-logo.png" width="150" alt="The Community Corner" style="display:block;height:auto;border:0"></td>
<td align="right" style="font:bold 11px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#F6E58D">${esc(label)}</td></tr></table></td></tr>
<tr><td style="background:#fff;padding:30px 28px 26px;font:15px/1.6 Arial,sans-serif;color:#0B1F3A">${body}
${btn ? `<table role="presentation" style="margin-top:24px"><tr><td style="background:#C3262E"><a href="${btn.href}" style="display:inline-block;padding:14px 26px;font:bold 16px Arial,sans-serif;color:#fff;text-decoration:none">${esc(btn.text)} &rarr;</a></td></tr></table>` : ""}
</td></tr></table></td></tr></table></body></html>`;

// ---------- phone pop-ups ----------
const vapidPriv = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
if (vapidPriv) webpush.setVapidDetails("mailto:submissions@ourcommunitycorner.com", VAPID_PUBLIC, vapidPriv);
async function push(db: DB, owners: { kind: "writer" | "editor"; ids?: string[] }, title: string, body: string, url: string, skip?: string) {
  if (!vapidPriv) return;
  let q = db.from("writer_push").select("endpoint,owner_id,sub").eq("kind", owners.kind);
  if (owners.ids) { if (!owners.ids.length) return; q = q.in("owner_id", owners.ids); }
  const subs = ((await q).data ?? []).filter((s) => s.owner_id !== skip);
  await Promise.all(subs.map(async (s) => {
    try { await webpush.sendNotification(s.sub, JSON.stringify({ title, body, url })); }
    catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) await db.from("writer_push").delete().eq("endpoint", s.endpoint); }
  }));
}

// ---------- deadlines ----------
// default: the coming Monday at 11:59 PM New York time. Editors can set a different one per issue, and per writer.
function nyOffset(d: Date) { // minutes New York is behind UTC on that date
  const ny = new Date(d.toLocaleString("en-US", { timeZone: "America/New_York" })), utc = new Date(d.toLocaleString("en-US", { timeZone: "UTC" }));
  return (utc.getTime() - ny.getTime()) / 60000;
}
function defaultDue() {
  const now = new Date(), ny = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const d = new Date(ny); d.setHours(23, 59, 0, 0);
  let add = (1 - d.getDay() + 7) % 7; if (add === 0 && ny > d) add = 7; d.setDate(d.getDate() + add);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59) + nyOffset(now) * 60000).toISOString();
}
async function dues(db: DB, next: number) {
  const v = (await db.from("settings").select("value").eq("key", "writers_due").maybeSingle()).data?.value ?? {};
  const base = v.issue === next && v.due ? v.due : defaultDue();
  const per: Record<string, string> = v.issue === next ? v.writers ?? {} : {};
  return { base, per, of: (id: string) => per[id] || base, raw: v, words: v.issue === next ? Number(v.words) || 0 : 0 };
}

async function withPhotos(db: DB, rows: Record<string, unknown>[]) {
  return Promise.all(rows.map(async (m) => m.photo ? { ...m, photo: (await db.storage.from("writers").createSignedUrl(String(m.photo), 60 * 60 * 24)).data?.signedUrl ?? "" } : m));
}
const room = (r: string) => r === "group" ? "group" : /^[0-9a-f-]{36}$/.test(r) ? r : "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const key = Deno.env.get("RESEND_API_KEY") ?? "";
    const form = (req.headers.get("content-type") || "").includes("multipart/form-data") ? await req.formData() : null;
    const data: Record<string, unknown> = form ? Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) : await req.json().catch(() => ({}));
    const action = String(data.action || "");
    const latest = (await db.from("issues").select("num").eq("published", true).order("num", { ascending: false }).limit(1).maybeSingle()).data?.num ?? 0;
    const next = latest + 1;
    const D = await dues(db, next);

    // ---------- hourly timer ----------
    if (action === "remind") {
      const st = (await db.from("settings").select("value").eq("key", "writers_state").maybeSingle()).data?.value ?? {};
      const done: string[] = st.issue === next ? st.reminded ?? [] : [];
      const ws = (await db.from("writers").select("id,name,col,email,family").eq("active", true)).data ?? [];
      const sent = new Set(((await db.from("writer_posts").select("writer_id").eq("issue", next)).data ?? []).map((p) => p.writer_id));
      for (const k of (await db.from("writer_skips").select("writer_id").eq("issue", next)).data ?? []) sent.add(k.writer_id);
      // new issue out: tell every writer (the first run just remembers the current issue)
      let announced = st.announced ?? latest;
      if (latest > announced) {
        const cols = (await db.from("issues").select("columns").eq("num", latest).maybeSingle()).data?.columns ?? [];
        const slug = (t: string) => String(t || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-");
        for (const w of ws) {
          const c = (cols as { name?: string; by?: string }[]).find((c) => c && slug(c.by ?? "") === slug(w.name));
          await push(db, { kind: "writer", ids: [w.family || w.id] }, `Issue #${latest} is out`, c ? `Your ${c.name} is in it. Tap to see.` : "Tap to read it.", c ? "/writers/#new" : "/");
        }
        announced = latest;
      }
      const now = Date.now(); let n = 0;
      for (const w of ws) {
        const due = new Date(D.of(w.id)).getTime();
        if (sent.has(w.id) || done.includes(w.id) || now < due - 24 * 3600e3 || now > due) continue;
        const when = new Date(due).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", hour: "numeric", minute: "2-digit" });
        if (/@/.test(w.email)) await mail(key, [w.email], `Your ${w.col || "column"} for issue #${next} is due ${when}`, frame("Writers Corner",
          `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#C3262E">Issue #${next}</div>
           <div style="font:bold 30px/1.1 Arial,sans-serif;margin:6px 0 14px">Hey ${esc(w.name.split(" ")[0])}, your ${esc(w.col || "column")} is due ${esc(when)}.</div>
           <p style="margin:0">Takes two minutes: open the Writers Corner, paste it in or attach your file, hit Send. Already sent it another way? Ignore this.</p>`,
          { text: "Open the Writers Corner", href: `${SITE}/writers/` }));
        await push(db, { kind: "writer", ids: [w.family || w.id] }, `Due ${when}`, `Your ${w.col || "column"} for issue #${next}. Tap to send it in.`, "/writers/");
        done.push(w.id); n++;
      }
      await db.from("settings").upsert({ key: "writers_state", value: { ...st, issue: next, reminded: done, announced } });
      return json({ reminded: n });
    }

    // ---------- PIN check (writers and editors) ----------
    const pin = String(data.pin || "").replace(/\D/g, "");
    if (pin.length !== 4) return json({ error: "Type your 4-digit PIN." }, 400);
    const guard = (await db.from("settings").select("value").eq("key", "writers_guard").maybeSingle()).data?.value ?? {};
    const now = Date.now();
    if (guard.until && now < guard.until) return json({ error: "Too many wrong PINs. Try again in an hour." }, 429);
    const isEd = action.startsWith("e") || ["due", "done", "words", "pin", "final", "note"].includes(action);
    const people = (await db.from(isEd ? "editors" : "writers").select(isEd ? "id,name,pin_hash" : "id,name,col,email,pin_hash").eq("active", true)).data ?? [];
    let me: Record<string, string> | undefined;
    for (const p of people as Record<string, string>[]) if (p.pin_hash === await sha(`${p.id}:${pin}`)) { me = p; break; }
    if (!me) {
      // 4-digit PINs: 10 wrong tries in an hour locks logins for an hour
      const fails = (guard.since && now - guard.since < 60 * 60e3 ? guard.fails || 0 : 0) + 1;
      await db.from("settings").upsert({ key: "writers_guard", value: { fails, since: fails === 1 ? now : guard.since, until: fails >= 10 ? now + 60 * 60e3 : 0 } });
      await new Promise((ok) => setTimeout(ok, 800));
      return json({ error: "That PIN didn't work. Check it and try again." }, 401);
    }
    const who = isEd ? "editor" : "writer";

    // ---------- chat (both) ----------
    if (action === "chat" || action === "echat") {
      let r = String(data.room || "");
      if (!isEd) r = r === "group" ? "group" : me.id;   // a writer only sees their own chat + the group
      r = room(r); if (!r) return json({ error: "Which chat?" }, 400);
      const after = Number(data.after) || 0;
      let q = db.from("writer_msgs").select("id,who,author_id,author,body,photo,created_at").eq("room", r);
      q = after ? q.gt("id", after).order("id").limit(200) : q.order("id", { ascending: false }).limit(100);
      const rows = await withPhotos(db, (await q).data ?? []);
      const pinned = r === "group" ? (await db.from("settings").select("value").eq("key", "writers_pin").maybeSingle()).data?.value ?? null : null;
      return json({ room: r, msgs: after ? rows : rows.reverse(), pinned: pinned && pinned.id ? pinned : null });
    }
    if (action === "say" || action === "esay") {
      let r = String(data.room || ""); if (!isEd) r = r === "group" ? "group" : me.id; r = room(r);
      if (r === "group" && !isEd) return json({ error: "Only editors post in the group room. Message the editors in your own chat." }, 403);
      const body = String(data.body || "").trim().slice(0, 4000);
      const pf = form?.get("photo");
      let photo = "";
      if (pf instanceof File && pf.size) {
        if (pf.size > MAX) return json({ error: "That photo is too big (15 MB max)." }, 400);
        if (!/\.(jpe?g|png|heic|heif|webp|gif)$/i.test(pf.name)) return json({ error: "That photo type isn't allowed." }, 400);
        photo = `chat/${r}/${Date.now()}-${pf.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`;
        const up = await db.storage.from("writers").upload(photo, pf, { contentType: pf.type || undefined });
        if (up.error) throw new Error(up.error.message);
      }
      if (!r || (!body && !photo)) return json({ error: "Type a message first." }, 400);
      const ins = await db.from("writer_msgs").insert({ room: r, who, author_id: me.id, author: me.name, body, photo }).select("id,who,author_id,author,body,photo,created_at").single();
      if (ins.error) throw new Error(ins.error.message);
      const short = !body ? "Sent a photo" : body.length > 120 ? body.slice(0, 117) + "..." : body;
      if (r === "group") {
        await push(db, { kind: "writer" }, `${me.name} in the writers chat`, short, "/writers/#chat", me.id);
        await push(db, { kind: "editor" }, `${me.name} in the writers chat`, short, "/writers/editors/#chat", me.id);
      } else if (isEd) await push(db, { kind: "writer", ids: [r] }, `Message from ${me.name} (editor)`, short, "/writers/#chat");
      else await push(db, { kind: "editor" }, `${me.name} wrote you`, short, `/writers/editors/#w-${me.id}`);
      return json({ msg: (await withPhotos(db, [ins.data]))[0] });
    }
    if (action === "push" || action === "epush") {
      const sub = data.sub as { endpoint?: string } | undefined;
      if (!sub || typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint)) return json({ error: "No subscription" }, 400);
      await db.from("writer_push").upsert({ endpoint: sub.endpoint, owner_id: me.id, kind: who, sub });
      return json({ ok: true, key: VAPID_PUBLIC });
    }

    // ---------- writers ----------
    // family login: one PIN opens the parent's column plus every column linked to it (kids' columns); "as" picks which one
    const main = me;
    const fam = isEd ? [] : ((await db.from("writers").select("id,name,col,email").eq("family", main.id).eq("active", true).order("created_at")).data ?? []) as Record<string, string>[];
    if (fam.length && data.as) { const k = fam.find((f) => f.id === String(data.as)); if (k) me = k; }
    const famList = async () => {
      if (!fam.length) return [];
      const all = [main, ...fam], ids = all.map((w) => w.id);
      const sent = new Set(((await db.from("writer_posts").select("writer_id").eq("issue", next).in("writer_id", ids)).data ?? []).map((p) => p.writer_id));
      const sk = new Set(((await db.from("writer_skips").select("writer_id").eq("issue", next).in("writer_id", ids)).data ?? []).map((p) => p.writer_id));
      return all.map((w) => ({ id: w.id, name: w.name, col: w.col, sent: sent.has(w.id), skip: sk.has(w.id) }));
    };
    const myPosts = async () => ((await db.from("writer_posts").select("id,issue,body,file,photo,final_photo,seen_at,final,title,byline,created_at").eq("writer_id", me!.id).order("created_at", { ascending: false }).limit(60)).data ?? [])
      .map((p) => ({ issue: p.issue, at: p.created_at, body: p.body, file: p.file.split("/").pop()?.replace(/^\d+-/, "") || "", photo: !!p.photo, seen: !!p.seen_at, final: p.final || "", title: p.title || "", byline: p.byline || "", fphoto: p.final ? (p.final_photo === "none" ? "" : p.final_photo || p.photo || "") : "" }));
    const myPostsSigned = async () => Promise.all((await myPosts()).map(async (p) => ({ ...p, fphoto: p.fphoto ? (await db.storage.from("writers").createSignedUrl(p.fphoto, 60 * 60 * 24)).data?.signedUrl ?? "" : "" })));
    // on-time streak: issues in a row (newest first) where their first send beat the deadline (skipped weeks don't break it)
    const allPosts = (await db.from("writer_posts").select("writer_id,issue,due,created_at").order("created_at")).data ?? [];
    const allSkips = (await db.from("writer_skips").select("writer_id,issue")).data ?? [];
    const streakOf = (id: string) => {
      const first = new Map<number, { due: string | null; created_at: string }>();
      for (const p of allPosts) if (p.writer_id === id && !first.has(p.issue)) first.set(p.issue, p);
      const skips = new Set(allSkips.filter((k) => k.writer_id === id).map((k) => k.issue));
      let n = 0, i = first.has(next) || skips.has(next) ? next : next - 1;
      while (first.has(i) || skips.has(i)) { const p = first.get(i); if (p) { if (p.due && p.created_at > p.due) break; n++; } i--; }
      return n;
    };
    const streak = async () => streakOf(me!.id);
    const mine = async () => ({ id: me!.id, name: me!.name, col: me!.col, next, latest, due: D.of(me!.id), words: D.words,
      skip: !!(await db.from("writer_skips").select("issue").eq("writer_id", me!.id).eq("issue", next).maybeSingle()).data, streak: await streak(), posts: await myPostsSigned(), vapid: VAPID_PUBLIC,
      main: main.id, family: await famList() });
    if (action === "login") {
      const ws = (await db.from("writers").select("id,name,col").eq("active", true)).data ?? [];
      return json({ ...(await mine()), board: ws.map((w) => ({ name: w.name, col: w.col, streak: streakOf(w.id), me: w.id === me!.id })) });
    }
    if (action === "skip") {
      if (data.on) {
        await db.from("writer_skips").upsert({ writer_id: me.id, issue: next });
        await push(db, { kind: "editor" }, `${me.name} is skipping #${next}`, `No ${me.col || "column"} this week.`, `/writers/editors/#w-${me.id}`);
      } else await db.from("writer_skips").delete().eq("writer_id", me.id).eq("issue", next);
      return json(await mine());
    }

    if (action === "submit") {
      if (!form) return json({ error: "Send it as a form." }, 400);
      const body = String(data.body || "").slice(0, 60000).trim();
      const save = async (f: FormDataEntryValue | null, kind: string, ok: RegExp) => {
        if (!(f instanceof File) || !f.size) return "";
        if (f.size > MAX) throw new Error(`That ${kind} is too big (15 MB max).`);
        if (!ok.test(f.name)) throw new Error(`That ${kind} type isn't allowed.`);
        const path = `${me!.id}/${next}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_").slice(-80)}`;
        const up = await db.storage.from("writers").upload(path, f, { contentType: f.type || undefined });
        if (up.error) throw new Error(up.error.message);
        return path;
      };
      const prev = (await db.from("writer_posts").select("file,photo").eq("writer_id", me.id).eq("issue", next).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
      const due = D.of(me.id);
      if (prev && Date.now() > Date.parse(due)) return json({ error: "The deadline passed, so it can't be changed here anymore. Message the editors if something needs fixing." }, 403);
      const file = await save(form.get("file"), "file", ANYFILE) || (prev && data.keepfile !== "0" ? prev.file : "");
      const photo = await save(form.get("photo"), "photo", /\.(jpe?g|png|heic|heif|webp|gif)$/i) || (prev ? prev.photo : "");
      if (!body && !file) return json({ error: "Type your column or attach a file first." }, 400);
      const title = String(data.title || "").trim().slice(0, 120), byline = String(data.byline || "").trim().slice(0, 120);
      const ins = await db.from("writer_posts").insert({ writer_id: me.id, issue: next, body, file, photo, due, title, byline });
      await db.from("writer_skips").delete().eq("writer_id", me.id).eq("issue", next);
      if (ins.error) throw new Error(ins.error.message);
      if (prev) { // an edit: no email, just a pop-up for the editors
        await push(db, { kind: "editor" }, `${me.name} updated ${me.col || "their column"}`, `For issue #${next}`, `/writers/editors/`);
        return json({ ok: true, edited: true, ...(await mine()) });
      }
      const link = async (p: string) => p ? (await db.storage.from("writers").createSignedUrl(p, 60 * 60 * 24 * 7)).data?.signedUrl ?? "" : "";
      const fl = await link(file), ph = await link(photo);
      await mail(key, TEAM, `New column: ${title || me.col || "Column"} by ${byline || me.name} (#${next})`, frame("Writers Corner",
        `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#C3262E">For issue #${next}</div>
         <div style="font:bold 28px/1.15 Arial,sans-serif;margin:6px 0 16px">${esc(me.name)} sent in ${esc(title || me.col || "their column")}</div>${byline && byline !== me.name ? `<p style="margin:0 0 8px">Byline: <b>${esc(byline)}</b></p>` : ""}
         ${fl ? `<p style="margin:0 0 8px"><a href="${fl}" style="color:#0E4C8A;font-weight:bold">Download the file</a> <span style="color:#667180">(link works 7 days)</span></p>` : ""}
         ${ph ? `<p style="margin:0 0 8px"><a href="${ph}"><img src="${ph}" width="160" alt="Their photo" style="border:3px solid #0B1F3A;display:block"></a></p>` : ""}
         ${body ? `<div style="white-space:pre-wrap;margin-top:14px;padding:16px 18px;background:#F5F6F8;border-left:5px solid #F6E58D">${esc(body)}</div>` : ""}`,
        { text: "Open the Editors page", href: `${SITE}/writers/editors/` }), me.email);
      await push(db, { kind: "editor" }, `${me.name} sent in ${me.col || "their column"}`, `For issue #${next}`, `/writers/editors/`);
      return json({ ok: true, ...(await mine()) });
    }

    // ---------- editors ----------
    if (action === "elogin") {
      const ws = (await db.from("writers").select("id,name,col,email").eq("active", true).order("name")).data ?? [];
      const posts = (await db.from("writer_posts").select("id,writer_id,issue,body,file,photo,final_photo,done,final,title,byline,created_at").order("created_at", { ascending: false }).limit(120)).data ?? [];
      await db.from("writer_posts").update({ seen_at: new Date().toISOString() }).is("seen_at", null);
      const sign = async (p: string) => p ? (await db.storage.from("writers").createSignedUrl(p, 60 * 60 * 4)).data?.signedUrl ?? "" : "";
      const out = await Promise.all(posts.map(async (p) => ({ ...p, file: p.file ? { name: p.file.split("/").pop()!.replace(/^\d+-/, ""), url: await sign(p.file) } : null, photo: p.photo ? await sign(p.photo) : "", final_photo: p.final_photo === "none" ? "none" : p.final_photo ? await sign(p.final_photo) : "" })));
      const last = (await db.from("writer_msgs").select("room,id,who,created_at").order("id", { ascending: false }).limit(400)).data ?? [];
      const lastBy: Record<string, { id: number; who: string; at: string }> = {};
      for (const m of last) if (!lastBy[m.room]) lastBy[m.room] = { id: m.id, who: m.who, at: m.created_at };
      const skips = new Set(((await db.from("writer_skips").select("writer_id").eq("issue", next)).data ?? []).map((k) => k.writer_id));
      const notes = posts.length ? (await db.from("writer_notes").select("id,post_id,author,body,created_at").in("post_id", posts.map((p) => p.id)).order("id")).data ?? [] : [];
      const tr = (await db.from("writer_trash").select("batch,post,deleted_by,deleted_at").gt("deleted_at", new Date(Date.now() - 30 * 864e5).toISOString()).order("id", { ascending: false }).limit(60)).data ?? [];
      const trash = [...new Map(tr.map((t) => [t.batch, { batch: t.batch, issue: t.post.issue, title: t.post.title, byline: t.post.byline, writer_id: t.post.writer_id, by: t.deleted_by, at: t.deleted_at }])).values()].slice(0, 15);
      return json({ trash, id: me.id, name: me.name, next, due: D.base, words: D.words, notes, writers: ws.map((w) => ({ ...w, due: D.per[w.id] || "", sent: posts.some((p) => p.writer_id === w.id && p.issue === next), skip: skips.has(w.id) })), posts: out, last: lastBy, vapid: VAPID_PUBLIC });
    }
    if (action === "due") {
      const due = String(data.due || ""), w = String(data.writer || "");
      if (due && isNaN(Date.parse(due))) return json({ error: "That date didn't work." }, 400);
      const v = D.raw.issue === next ? D.raw : {};
      const nv = { ...v, issue: next, writers: { ...(v.writers ?? {}) } };
      if (w) { if (due) nv.writers[w] = new Date(due).toISOString(); else delete nv.writers[w]; }
      else nv.due = due ? new Date(due).toISOString() : "";
      await db.from("settings").upsert({ key: "writers_due", value: nv });
      // a new deadline means a new reminder
      const st = (await db.from("settings").select("value").eq("key", "writers_state").maybeSingle()).data?.value ?? {};
      if (st.issue === next) await db.from("settings").upsert({ key: "writers_state", value: { ...st, reminded: w ? (st.reminded ?? []).filter((x: string) => x !== w) : [] } });
      return json({ ok: true, due: nv.due || defaultDue(), writers: nv.writers });
    }
    if (action === "words") {
      const n = Math.max(0, Math.min(5000, Math.round(Number(data.words) || 0)));
      const v = D.raw.issue === next ? D.raw : {};
      await db.from("settings").upsert({ key: "writers_due", value: { ...v, issue: next, words: n } });
      return json({ ok: true, words: n });
    }
    if (action === "pin") {
      const id = Number(data.id) || 0;
      if (!id) { await db.from("settings").upsert({ key: "writers_pin", value: {} }); return json({ ok: true, pinned: null }); }
      const m = (await db.from("writer_msgs").select("id,author,body,created_at").eq("id", id).eq("room", "group").maybeSingle()).data;
      if (!m) return json({ error: "Only group messages can be pinned." }, 400);
      await db.from("settings").upsert({ key: "writers_pin", value: m });
      await push(db, { kind: "writer" }, "Pinned by the editors", m.body.slice(0, 120), "/writers/#chat");
      return json({ ok: true, pinned: m });
    }
    // ---------- issue builder: save/load the page layout, upload pictures for it ----------
    if (action === "etpl") {
      if (Array.isArray(data.save)) {
        if (data.save.length > 30 || JSON.stringify(data.save).length > 600000) return json({ error: "Too many templates." }, 400);
        await db.from("settings").upsert({ key: "layout_tpls", value: { list: data.save } });
        return json({ ok: true });
      }
      const list = ((await db.from("settings").select("value").eq("key", "layout_tpls").maybeSingle()).data?.value?.list ?? []) as { pieces?: { path?: string; url?: string }[]; pics?: { path?: string; url?: string }[] }[];
      for (const t of list) for (const pc of [...(t.pieces ?? []), ...(t.pics ?? [])]) if (pc.path) pc.url = (await db.storage.from("writers").createSignedUrl(pc.path, 60 * 60 * 24)).data?.signedUrl ?? "";
      return json({ list });
    }
    if (action === "elayout") {
      const iss = Number(data.issue) || next, k = `layout_${iss}`;
      if (data.save) {
        const v = data.save as { pieces?: unknown[] };
        if (!v || !Array.isArray(v.pieces) || JSON.stringify(v).length > 400000) return json({ error: "That layout is too big." }, 400);
        await db.from("settings").upsert({ key: k, value: { ...v, by: me.name, at: new Date().toISOString() } });
        return json({ ok: true });
      }
      const v = (await db.from("settings").select("value").eq("key", k).maybeSingle()).data?.value ?? null;
      if (v?.pieces) for (const pc of [...v.pieces, ...(v.pics ?? [])] as { path?: string; url?: string }[]) if (pc.path) pc.url = (await db.storage.from("writers").createSignedUrl(pc.path, 60 * 60 * 24)).data?.signedUrl ?? "";
      return json({ issue: iss, layout: v });
    }
    if (action === "eupload") {
      const f = form?.get("file");
      if (!(f instanceof File) || !f.size) return json({ error: "Pick a picture first." }, 400);
      if (f.size > MAX) return json({ error: "That picture is too big (15 MB max)." }, 400);
      if (!/\.(jpe?g|png|webp|gif)$/i.test(f.name)) return json({ error: "Use a JPG or PNG picture." }, 400);
      const path = `layout/${next}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_").slice(-60)}`;
      const up = await db.storage.from("writers").upload(path, f, { contentType: f.type || undefined });
      if (up.error) throw new Error(up.error.message);
      return json({ path, url: (await db.storage.from("writers").createSignedUrl(path, 60 * 60 * 24)).data?.signedUrl ?? "" });
    }
    // ---------- issue builder: send a finished issue to the site as a DRAFT (an admin publishes it + sends the email) ----------
    if (action === "epubfile" || action === "epublish") {
      const num = Number(data.num);
      if (!Number.isInteger(num) || num < 1 || num > latest + 5) return json({ error: "Check the issue number." }, 400);
      const ex = (await db.from("issues").select("num,published").eq("num", num).maybeSingle()).data;
      if (ex?.published) return json({ error: `Issue #${num} is already live on the site. Ask an admin to change it there.` }, 409);
      if (action === "epubfile") {
        const name = String(data.name || ""), f = form?.get("file");
        if (!/^(p\d{1,2}\.jpg|cover\.jpg|issue\.pdf|col\/[a-z0-9-]{1,60}\.jpg)$/.test(name)) return json({ error: "Bad file name" }, 400);
        if (!(f instanceof File) || !f.size || f.size > 25 * 1024 * 1024) return json({ error: "That file is missing or too big." }, 400);
        const up = await db.storage.from("issues").upload(`${num}/${name}`, f, { upsert: true, contentType: name.endsWith(".pdf") ? "application/pdf" : "image/jpeg", cacheControl: "60" });
        if (up.error) throw new Error(up.error.message);
        return json({ ok: true });
      }
      const pub = (path: string) => db.storage.from("issues").getPublicUrl(`${num}/${path}`).data.publicUrl;
      const cols = (Array.isArray(data.columns) ? data.columns : []).slice(0, 40).map((c: { name?: string; by?: string; ar?: number; slug?: string }) =>
        ({ name: String(c.name || "").slice(0, 80), by: String(c.by || "").slice(0, 80), ar: Number(c.ar) || 1, img: pub(`col/${String(c.slug || "").replace(/[^a-z0-9-]/g, "")}.jpg`) }));
      const row: Record<string, unknown> = { num, title: String(data.title || "").slice(0, 120), date: /^\d{4}-\d{2}-\d{2}$/.test(String(data.date)) ? data.date : new Date().toISOString().slice(0, 10),
        pages: Math.max(1, Math.min(40, Number(data.pages) || 1)), published: false, columns: cols };
      if (data.sponsors && typeof data.sponsors === "object") row.sponsors = data.sponsors;
      const { error } = await db.from("issues").upsert(row);
      if (error) throw new Error(error.message);
      await mail(key, TEAM, `Issue #${num} is ready to publish`, frame("Issue builder",
        `<div style="font:bold 30px/1.1 Arial,sans-serif;margin:0 0 14px">Issue #${num} is waiting for you.</div>
         <p style="margin:0">${esc(me.name)} built it in the issue builder (${row.pages} pages${cols.length ? `, ${cols.length} columns` : ""}). It's saved as a draft. Open the admin, check it, and hit Publish to put it on the site and email the subscribers.</p>`,
        { text: "Open the admin", href: `${SITE}/admin/` })).catch(() => {});
      return json({ ok: true, num });
    }
    if (action === "note") {
      const body = String(data.body || "").trim().slice(0, 2000);
      if (!body) return json({ error: "Type a note first." }, 400);
      const ins = await db.from("writer_notes").insert({ post_id: Number(data.id), editor_id: me.id, author: me.name, body }).select("id,post_id,author,body,created_at").single();
      if (ins.error) throw new Error(ins.error.message);
      return json({ note: ins.data });
    }
    if (action === "final") {
      const final = String(data.final || "").slice(0, 60000);
      const upd: Record<string, string> = { final };
      if (typeof data.title === "string" && data.title.trim()) upd.title = data.title.trim().slice(0, 120);
      if (typeof data.byline === "string" && data.byline.trim()) upd.byline = data.byline.trim().slice(0, 120);
      // photo: "none" = no photo, "layout/..." = a photo the editor uploaded, "" = the writer's own photo
      if (typeof data.photo === "string") upd.final_photo = data.photo === "none" || /^layout\/\d+\/[\w.\-]+$/.test(data.photo) ? data.photo : (null as unknown as string);
      const row = (await db.from("writer_posts").update(upd).eq("id", Number(data.id)).select("writer_id,issue").single()).data;
      if (row && final) await push(db, { kind: "writer", ids: [row.writer_id] }, "Here's how it'll run", `The editors finished your column for #${row.issue}.`, "/writers/#sent");
      return json({ ok: true });
    }
    if (action === "done") {
      const { error } = await db.from("writer_posts").update({ done: !!data.done }).eq("id", Number(data.id));
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }
    // delete an article: it moves to writer_trash (files stay put), so "Undo" can bring it back for 30 days
    if (action === "edel") {
      const { data: batch, error } = await db.rpc("trash_writer_post", { p_id: Number(data.id), p_by: me.name });
      if (error) throw new Error(error.message);
      if (!batch) return json({ error: "That one is already gone." }, 404);
      return json({ ok: true, batch });
    }
    if (action === "eundel") {
      const { data: n, error } = await db.rpc("untrash_writer_post", { p_batch: String(data.batch || "") });
      if (error) throw new Error(error.message);
      if (!n) return json({ error: "That one can't be found. It may already be back." }, 404);
      return json({ ok: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
