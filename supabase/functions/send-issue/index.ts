// Emails a published issue to every active subscriber, using Resend.
// Called from /admin. Only admins can run it. Each issue is emailed once.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = "https://community-corner.org";
const FROM = "Community Corner <news@community-corner.org>";
const REPLY_TO = "submissions@ourcommunitycorner.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

type Times = { candles: string; ends: string };
// Shabbos times for the week of the issue (Monsey 10952, 18 min candles, ends 50 min after sunset), from Hebcal
async function shabbosTimes(issue: any): Promise<Times> {
  const fallback = { candles: issue.yomtov || "", ends: issue.tzais || "" };
  try {
    const d = new Date((issue.date || new Date().toISOString().slice(0, 10)) + "T12:00:00Z");
    const r = await fetch(`https://www.hebcal.com/shabbat?cfg=json&zip=10952&M=off&b=18&m=50&gy=${d.getUTCFullYear()}&gm=${d.getUTCMonth() + 1}&gd=${d.getUTCDate()}`);
    const items: any[] = (await r.json()).items || [];
    const t = (c: string) => { const x = items.find((i) => i.category === c)?.date; return x ? new Date(x).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) : ""; };
    return { candles: t("candles") || fallback.candles, ends: t("havdalah") || fallback.ends };
  } catch { return fallback; }
}
const F = "Helvetica,Arial,sans-serif", A = "'Arial Black',Helvetica,Arial,sans-serif";
const btn = (href: string, label: string, bg: string, fg: string, border = bg) =>
  `<td style="background:${bg};border:2px solid ${border}"><a href="${href}" style="display:block;padding:14px 22px;font:bold 16px ${F};color:${fg};text-decoration:none">${label}</a></td>`;
const columns = (issue: any) => (issue.columns || []).map((c: any) => c?.name).filter((n: string) => n && !/parsha question/i.test(n));
const parsha = (issue: any) => {
  const p = issue.fun?.parsha || {};
  return { q: String(p.question || "").replace(/^\s*Q[.:]\s*/, ""), lastQ: p.lastQ || "", lastA: p.lastA || "" };
};
const share = `https://wa.me/?text=${encodeURIComponent(`I get the Community Corner every Friday by email, free. Sign up here: ${SITE}/?ref=friend#subscribe`)}`;

// Design D: clean white + huge type, scoreboard Shabbos times, plum Parsha Question, bring-a-friend box
function emailHtml(issue: any, cover: string, pdf: string, unsub: string, times: Times) {
  const title = issue.title || `Issue #${issue.num}`, read = `${SITE}/?ref=email#${issue.num}`;
  const cols = columns(issue), pq = parsha(issue);
  const time = (label: string, v: string) => `<td width="49%" style="background:#0B0B0C;padding:14px 16px;white-space:nowrap"><span style="font:bold 11px ${F};letter-spacing:2px;color:#9A9AA0;text-transform:uppercase">${label}</span><br><span style="font:900 32px ${A};color:#F6E58D;white-space:nowrap">${esc(v)}</span></td>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#FFFFFF">
<div style="display:none;max-height:0;overflow:hidden">${esc(intro(issue)[0])}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff">
<tr><td style="background:#C3262E;padding:16px 20px"><img src="${SITE}/img/cc-logo.png" width="150" alt="Community Corner" style="display:block"></td></tr>
<tr><td style="padding:30px 0 4px"><p style="margin:0;font:bold 13px ${F};letter-spacing:3px;color:#C3262E;text-transform:uppercase">Issue #${issue.num} · Out now</p><h1 style="margin:8px 0 0;font:900 46px/1 ${A};letter-spacing:-1px;color:#0B0B0C">${esc(title)}</h1>${issue.hebrew ? `<p style="margin:10px 0 0;font:18px ${F};color:#77787D">${esc(issue.hebrew)}</p>` : ""}</td></tr>
<tr><td style="padding:18px 0 0;font:16px/1.5 ${F};color:#0B0B0C">${esc(intro(issue)[0])}</td></tr>
${times.candles ? `<tr><td style="padding:22px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${time("Candles", times.candles)}<td width="2%"></td>${times.ends ? time("Shabbos ends", times.ends) : "<td></td>"}</tr></table></td></tr>` : `<tr><td style="padding:12px 0"></td></tr>`}
<tr><td><a href="${read}"><img src="${cover}" width="600" alt="Cover of issue ${issue.num}" style="display:block;width:100%;height:auto;border:3px solid #0B0B0C"></a></td></tr>
<tr><td style="padding:20px 0 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${btn(read, "Read online", "#C3262E", "#fff")}<td width="10"></td>${btn(pdf, "Download PDF", "#fff", "#0B0B0C", "#0B0B0C")}</tr></table></td></tr>
${cols.length ? `<tr><td style="padding:38px 0 0"><p style="margin:0 0 6px;border-top:3px solid #0B0B0C;padding-top:12px;font:900 22px ${A};color:#0B0B0C">Inside this week</p>${cols.map((c: string) => `<p style="margin:0;padding:9px 0;border-bottom:1px solid #E6E6E8;font:16px ${F};color:#0B0B0C">${esc(c)}</p>`).join("")}</td></tr>` : ""}
${pq.q ? `<tr><td style="padding:34px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#4A2770"><tr><td style="padding:22px"><p style="margin:0 0 6px;font:bold 12px ${F};letter-spacing:2px;color:#F6E58D;text-transform:uppercase">Parsha Question</p><p style="margin:0;font:900 22px/1.3 ${A};color:#fff">${esc(pq.q)}</p>${pq.lastA ? `<p style="margin:14px 0 0;font:14px/1.5 ${F};color:#E6DDF0">Last week: ${esc(pq.lastQ)} <b style="color:#fff">${esc(pq.lastA)}</b></p>` : ""}</td></tr></table></td></tr>` : ""}
<tr><td style="padding:30px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:3px solid #0B0B0C"><tr><td style="padding:20px 22px"><p style="margin:0;font:900 22px ${A};color:#0B0B0C">Bring a friend.</p><p style="margin:6px 0 14px;font:15px ${F};color:#55565B">Forward this email or send the free sign-up link.</p><table role="presentation" cellpadding="0" cellspacing="0"><tr>${btn(share, "Send on WhatsApp", "#25D366", "#fff")}</tr></table></td></tr></table></td></tr>
<tr><td style="padding:26px 0 10px;font:12px ${F};color:#77787D">You're getting this because you subscribed at community-corner.org. <a href="${unsub}" style="color:#77787D">Unsubscribe</a></td></tr>
</table></td></tr></table></body></html>`;
}

// A real sentence about this week's paper (spam filters distrust emails that are only pictures)
function intro(issue: any): string[] {
  return [`The new Community Corner${issue.title ? " for " + issue.title : ""} is out. Read it online or download the PDF to print for your Shabbos table.`];
}
// The same email as plain text, for inboxes (and spam filters) that want it
function emailText(issue: any, pdf: string, unsub: string, times: Times) {
  const cols = columns(issue), pq = parsha(issue);
  return [`Community Corner - Issue #${issue.num}${issue.title ? ": " + issue.title : ""}`, "",
    ...intro(issue).flatMap((t) => [t, ""]),
    times.candles ? `Candles ${times.candles}${times.ends ? "  ·  Shabbos ends " + times.ends : ""}\n` : "",
    `Read online: ${SITE}/?ref=email#${issue.num}`, `Download PDF: ${pdf}`, "",
    cols.length ? `Inside this week:\n${cols.map((c: string) => "- " + c).join("\n")}\n` : "",
    pq.q ? `Parsha Question: ${pq.q}${pq.lastA ? `\nLast week: ${pq.lastQ} ${pq.lastA}` : ""}\n` : "",
    `Bring a friend: forward this email, or send them ${SITE}/?ref=friend#subscribe`, "",
    `You're getting this because you subscribed at community-corner.org.`, `Unsubscribe: ${unsub}`].join("\n");
}
const unsubHeaders = (unsub: string) => ({ "List-Unsubscribe": `<${unsub}>, <mailto:${REPLY_TO}?subject=Unsubscribe>` });

// When should an automatic send go out?  Friday 8:00 AM New York time.
// Returns null when it's already Friday morning or later that day (send now), otherwise the upcoming Friday 8 AM.
function fridayMorning(): Date | null {
  const now = new Date();
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(now)) p[x.type] = x.value;
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), hour = +p.hour % 24;
  if (dow === 5 && hour >= 8) return null;
  const wallAsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, hour, +p.minute);
  const offset = wallAsUtc - Math.floor(now.getTime() / 60000) * 60000;          // New York's distance from UTC right now
  const ahead = (5 - dow + 7) % 7;
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day + ahead, 8, 0) - offset);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) return json({ error: "RESEND_API_KEY secret is missing" }, 500);

    // Only admins
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await db.auth.getUser(jwt);
    const me = u?.user?.email?.toLowerCase();
    if (!me) return json({ error: "Please log in again" }, 401);
    const { data: admin } = await db.from("admins").select("email").ilike("email", me).maybeSingle();
    if (!admin) return json({ error: "Not an admin" }, 403);

    const { num, test, when, ping, requeue } = await req.json();
    if (ping) return json({ version: 2 });           // lets /admin check this copy knows how to wait for Friday
    // when === "friday": hold the email until Friday 8 AM (New York). Anything else sends right now.
    const sendAt = !test && when === "friday" ? fridayMorning() : null;
    const { data: issue } = await db.from("issues").select("*").eq("num", num).single();
    if (!issue) return json({ error: "Issue not found" }, 404);
    if (!test && !issue.published) return json({ error: "Publish the issue first" }, 400);
    // requeue: swap emails still waiting for Friday with fresh copies (same people, same time).
    // The old one must be cancelled before its new one is queued, so nobody can get two. Stops at the first problem.
    if (requeue) {
      const { data: q } = await db.from("subscribers").select("email,token,last_id,last_event,last_at,unsubscribed").eq("last_what", `#${num}`).in("last_event", ["scheduled", "pulled"]);
      const waiting = (q ?? []) as any[];
      if (!waiting.length) return json({ error: "Nothing is waiting to go out" }, 404);
      if (waiting.some((s) => new Date(s.last_at).getTime() < Date.now() + 15 * 60000)) return json({ error: "Too close to send time" }, 409);
      const times = await shabbosTimes(issue), base = `${url}/storage/v1/object/public/issues/${num}`;
      const H = { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" };
      let swapped = 0, pulled = 0;
      for (const s of waiting) {
        if (s.last_event === "scheduled") {
          const c = await fetch(`https://api.resend.com/emails/${s.last_id}/cancel`, { method: "POST", headers: H });
          if (!c.ok) return json({ error: `Couldn't cancel: ${await c.text()}`, swapped, pulled, total: waiting.length }, 502);
          await db.from("subscribers").update({ last_event: "pulled" }).eq("email", s.email);
          await sleep(550);
        }
        if (s.unsubscribed) { pulled++; continue; }
        const unsub = `${SITE}/unsubscribe.html?t=${s.token}`, at = new Date(s.last_at).toISOString();
        const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: H, body: JSON.stringify({
          from: FROM, to: [s.email], reply_to: REPLY_TO, subject: `Community Corner #${num}${issue.title ? ": " + issue.title : ""}`, scheduled_at: at,
          html: emailHtml(issue, `${base}/cover.jpg`, `${base}/issue.pdf`, unsub, times), text: emailText(issue, `${base}/issue.pdf`, unsub, times), headers: unsubHeaders(unsub) }) });
        if (!r.ok) return json({ error: `Couldn't queue the new one: ${await r.text()}`, swapped, pulled, total: waiting.length }, 502);
        await db.from("subscribers").update({ last_id: (await r.json()).id, last_event: "scheduled" }).eq("email", s.email);
        swapped++;
        await sleep(550);
      }
      return json({ swapped, pulled, total: waiting.length });
    }
    if (!test && issue.emailed_at) return json({ error: "This issue was already emailed", emailed_at: issue.emailed_at }, 409);

    const subs = test
      ? [{ email: me, token: "00000000-0000-0000-0000-000000000000" }]
      : (await db.from("subscribers").select("email,token").eq("unsubscribed", false)).data ?? [];
    if (!subs.length) return json({ sent: 0 });

    const times = await shabbosTimes(issue);
    const base = `${url}/storage/v1/object/public/issues/${num}`;
    const subject = `${test ? "[TEST] " : ""}Community Corner #${num}${issue.title ? ": " + issue.title : ""}`;
    let sent = 0;
    if (sendAt) {
      // scheduled emails go one at a time (Resend's bulk endpoint can't schedule)
      for (const s of subs as any[]) {
        const unsub = `${SITE}/unsubscribe.html?t=${s.token}`;
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: FROM, to: [s.email], reply_to: REPLY_TO, subject, scheduled_at: sendAt.toISOString(),
            html: emailHtml(issue, `${base}/cover.jpg`, `${base}/issue.pdf`, unsub, times),
            text: emailText(issue, `${base}/issue.pdf`, unsub, times),
            headers: unsubHeaders(unsub),
          }),
        });
        if (!r.ok) {
          // nothing scheduled yet: report it so /admin can say so. Some scheduled: mark it so nobody gets it twice.
          if (sent) await db.from("issues").update({ emailed_at: sendAt.toISOString() }).eq("num", num);
          return json({ error: `Resend said: ${await r.text()}`, sent }, 502);
        }
        sent++;
        if (!test) await db.from("subscribers").update({ last_id: (await r.json()).id, last_what: `#${num}`, last_event: "scheduled", last_at: sendAt.toISOString() }).eq("email", s.email);
        await sleep(550);                              // Resend allows 2 requests a second
      }
      await db.from("issues").update({ emailed_at: sendAt.toISOString() }).eq("num", num);
      return json({ sent, scheduled: sendAt.toISOString() });
    }
    for (let i = 0; i < subs.length; i += 100) {
      const batch = subs.slice(i, i + 100).map((s: any) => {
        const unsub = `${SITE}/unsubscribe.html?t=${s.token}`;
        return {
          from: FROM, to: [s.email], reply_to: REPLY_TO, subject,
          html: emailHtml(issue, `${base}/cover.jpg`, `${base}/issue.pdf`, unsub, times),
          text: emailText(issue, `${base}/issue.pdf`, unsub, times),
          headers: unsubHeaders(unsub),
        };
      });
      const r = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(batch),
      });
      if (!r.ok) return json({ error: `Resend said: ${await r.text()}`, sent }, 502);
      // remember each person's email so the alert robot can check it was delivered
      const ids: { id: string }[] = (await r.json()).data ?? [];
      if (!test) { const now = new Date().toISOString(); const chunk = subs.slice(i, i + 100) as any[];
        await Promise.all(ids.map((x, k) => chunk[k] && db.from("subscribers").update({ last_id: x.id, last_what: `#${num}`, last_event: "sent", last_at: now }).eq("email", chunk[k].email))); }
      sent += batch.length;
    }
    if (!test) await db.from("issues").update({ emailed_at: new Date().toISOString() }).eq("num", num);
    return json({ sent, test: !!test });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
