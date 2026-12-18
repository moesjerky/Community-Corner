// Writers Corner robot. The writer page (/writers/) talks to this; writers never touch the database directly.
//   login  {pin}                       -> who they are + what they've sent in lately
//   submit (form data: pin, body, file, photo) -> saves their column for the next issue and emails the team
//   remind {}                          -> Sunday evening timer: emails writers who haven't sent in yet (once a week)
// A PIN is checked against each writer's scrambled hash. Too many wrong PINs locks logins for 10 minutes.
import { createClient } from "npm:@supabase/supabase-js@2";

const TEAM = ["moshbeils@gmail.com", "submissions@ourcommunitycorner.com"];
const FROM = "Community Corner <news@community-corner.org>";
const SITE = "https://community-corner.org";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const MAX = 15 * 1024 * 1024; // 15 MB per file

async function mail(key: string, to: string[], subject: string, html: string, replyTo?: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, subject, html, ...(replyTo && /@/.test(replyTo) ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) throw new Error(`Resend: ${await r.text()}`);
  await new Promise((ok) => setTimeout(ok, 600));
}
// same navy frame as the other robot emails
const frame = (label: string, body: string, btn?: { text: string; href: string }) => `<!doctype html><html><body style="margin:0;background:#EDE5D0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDE5D0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:#0B1F3A;padding:22px 26px;border-bottom:5px solid #F6E58D"><table role="presentation" width="100%"><tr>
<td><img src="${SITE}/img/cc-logo.png" width="150" alt="The Community Corner" style="display:block;height:auto;border:0"></td>
<td align="right" style="font:bold 11px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#F6E58D">${esc(label)}</td></tr></table></td></tr>
<tr><td style="background:#fff;padding:30px 28px 26px;font:15px/1.6 Arial,sans-serif;color:#0B1F3A">${body}
${btn ? `<table role="presentation" style="margin-top:24px"><tr><td style="background:#C3262E"><a href="${btn.href}" style="display:inline-block;padding:14px 26px;font:bold 16px Arial,sans-serif;color:#fff;text-decoration:none">${esc(btn.text)} &rarr;</a></td></tr></table>` : ""}
</td></tr></table></td></tr></table></body></html>`;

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

    // ---------- Sunday reminder ----------
    if (action === "remind") {
      const ny = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
      const week = ny.toISOString().slice(0, 10);
      const g = (await db.from("settings").select("value").eq("key", "writers_state").maybeSingle()).data?.value ?? {};
      if (g.reminded === next) return json({ skipped: "already reminded for this issue" });
      const ws = (await db.from("writers").select("id,name,col,email").eq("active", true)).data ?? [];
      const sent = new Set(((await db.from("writer_posts").select("writer_id").eq("issue", next)).data ?? []).map((p) => p.writer_id));
      let n = 0;
      for (const w of ws) {
        if (sent.has(w.id) || !/@/.test(w.email) || !key) continue;
        await mail(key, [w.email], `Your ${w.col || "column"} for issue #${next} is due tomorrow`, frame("Writers Corner",
          `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#C3262E">Issue #${next}</div>
           <div style="font:bold 30px/1.1 Arial,sans-serif;margin:6px 0 14px">Hey ${esc(w.name.split(" ")[0])}, your ${esc(w.col || "column")} is due Monday night.</div>
           <p style="margin:0">Takes two minutes: open the Writers Corner, paste it in or attach your file, hit Send. Already sent it another way? Ignore this.</p>`,
          { text: "Open the Writers Corner", href: `${SITE}/writers/` }));
        n++;
      }
      await db.from("settings").upsert({ key: "writers_state", value: { ...g, reminded: next, remindedOn: week } });
      return json({ reminded: n });
    }

    // ---------- everything else needs a PIN ----------
    const pin = String(data.pin || "").replace(/\D/g, "");
    if (pin.length !== 6) return json({ error: "Type your 6-digit PIN." }, 400);
    const guard = (await db.from("settings").select("value").eq("key", "writers_guard").maybeSingle()).data?.value ?? {};
    const now = Date.now();
    if (guard.until && now < guard.until) return json({ error: "Too many wrong PINs. Try again in 10 minutes." }, 429);
    const ws = (await db.from("writers").select("id,name,col,email,pin_hash").eq("active", true)).data ?? [];
    let me: typeof ws[number] | undefined;
    for (const w of ws) if (w.pin_hash === await sha(`${w.id}:${pin}`)) { me = w; break; }
    if (!me) {
      const fails = (guard.since && now - guard.since < 10 * 60 * 1000 ? guard.fails || 0 : 0) + 1;
      await db.from("settings").upsert({ key: "writers_guard", value: { fails, since: fails === 1 ? now : guard.since, until: fails >= 20 ? now + 10 * 60 * 1000 : 0 } });
      await new Promise((ok) => setTimeout(ok, 800)); // slows down guessing
      return json({ error: "That PIN didn't work. Check it and try again." }, 401);
    }
    const posts = async () => ((await db.from("writer_posts").select("issue,body,file,photo,created_at").eq("writer_id", me!.id).order("created_at", { ascending: false }).limit(20)).data ?? [])
      .map((p) => ({ issue: p.issue, at: p.created_at, words: p.body.trim() ? p.body.trim().split(/\s+/).length : 0, file: p.file.split("/").pop()?.replace(/^\d+-/, "") || "", photo: !!p.photo }));

    if (action === "login") return json({ name: me.name, col: me.col, next, posts: await posts() });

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
      const file = await save(form.get("file"), "file", /\.(docx?|pdf|txt|rtf|pages|odt)$/i);
      const photo = await save(form.get("photo"), "photo", /\.(jpe?g|png|heic|heif|webp|gif)$/i);
      if (!body && !file) return json({ error: "Type your column or attach a file first." }, 400);
      const ins = await db.from("writer_posts").insert({ writer_id: me.id, issue: next, body, file, photo });
      if (ins.error) throw new Error(ins.error.message);
      if (key) {
        const link = async (p: string) => p ? (await db.storage.from("writers").createSignedUrl(p, 60 * 60 * 24 * 7)).data?.signedUrl ?? "" : "";
        const fl = await link(file), ph = await link(photo);
        await mail(key, TEAM, `New column: ${me.col || "Column"} by ${me.name} (#${next})`, frame("Writers Corner",
          `<div style="font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#C3262E">For issue #${next}</div>
           <div style="font:bold 28px/1.15 Arial,sans-serif;margin:6px 0 16px">${esc(me.name)} sent in ${esc(me.col || "their column")}</div>
           ${fl ? `<p style="margin:0 0 8px"><a href="${fl}" style="color:#0E4C8A;font-weight:bold">Download the file</a> <span style="color:#667180">(link works 7 days)</span></p>` : ""}
           ${ph ? `<p style="margin:0 0 8px"><a href="${ph}"><img src="${ph}" width="160" alt="Their photo" style="border:3px solid #0B1F3A;display:block"></a></p>` : ""}
           ${body ? `<div style="white-space:pre-wrap;margin-top:14px;padding:16px 18px;background:#F5F6F8;border-left:5px solid #F6E58D">${esc(body)}</div>` : ""}`,
          { text: "Open the admin", href: `${SITE}/admin/` }), me.email);
      }
      return json({ ok: true, next, posts: await posts() });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
