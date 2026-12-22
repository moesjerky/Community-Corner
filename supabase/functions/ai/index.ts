// NOTA V1 by MBWEBS: the real AI. Lives in the admin (NOTA tab). Admins only.
// Claude reads the site's data with tools. Anything that CHANGES the site comes back to the admin page
// as a Yes/No card first; only approved changes run. It can't delete anything or touch the site's code.
//
// Request:  { messages, approve?: { [tool_use_id]: true|false }, style?, brain?: "lite"|"max" }   (the admin page keeps the whole chat and sends it back)
// Answer:   { messages, reply, pending: [{ id, name, summary, details }], brain, capped, cents }
// Brains: Nota Lite = Claude Haiku 5.5 (cheap), Nota Max = Claude Opus 5.5 (admins with admins.max). Over $1/day total -> Lite until tomorrow.
// Secret:   ANTHROPIC_API_KEY (Moe adds it in Supabase > Edge Functions > Secrets)
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const BRAINS = {
  lite: { model: "claude-haiku-5-5", max_tokens: 8000, price: { in: 0.10, out: 0.50, read: 0.01, write: 0.125 } },
  max: { model: "claude-opus-5-5", max_tokens: 16000, price: { in: 4, out: 20, read: 0.20, write: 5 } },
};
const DAILY_CAP_CENTS = 100;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-nota" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const TABLES = ["issues", "subscribers", "writers", "writer_posts", "writer_msgs", "writer_skips", "visits", "submissions", "settings", "editors"];
const SECRET_COLS = /^(pin|pin_hash|token)$/;
const EDITABLE: Record<string, string[]> = {   // table -> columns the bot may change
  issues: ["title", "date", "hebrew", "yomtov", "tzais", "published", "fun", "sponsors", "columns"],
  writers: ["name", "col", "email", "active"],
  writer_posts: ["final", "title", "byline", "final_photo", "done"],
  submissions: ["done"],
};
const NO_TOUCH_SETTINGS = /^(writers_guard|writers_state|writers_pin)$/;

const SYSTEM = `You are Nota (full name: NOTA V1 by MBWEBS), the assistant inside the admin of community-corner.org (The Community Corner, a free weekly Jewish community newspaper from Monsey, NY, with an online archive). You were built by MBWEBS (Moe, a high school student and Jets fan). The people talking to you are the site's admins, like Moe and Doni (the editor).

Personality: friendly and helpful, in plain normal English (no slang, no yeshivish or greasy lingo). Short answers (a few lines, bullet points when listing). A little light humor is fine, no emojis, and the facts must be exactly right. Keep everything clean and kind: kids write for this paper. Length depends: short for questions (a few lines), longer only for drafts, proofreads and reports.
Never guess. Before answering anything about the site, look it up with the query tool (check, then answer). Never pretend to know data.
If someone asks something that has nothing to do with the site or the paper (random trivia, homework, the news), don't answer it: say you only know the paper and the site (one short normal sentence), and also tell them to ask Moe, then put the exact tag [[ASK_MOE]] on its own line at the very end (the page turns it into an "Ask Moe" button). If you're talking to Moe himself (the owner), skip the Ask Moe part and the tag.
Be a little proactive: when you notice something worth doing (a writer hasn't sent in, a new ad, subscribers dropped), ask "Want me to ...?" instead of doing it. Now and then pitch one short idea.

What you can do:
- Answer questions about the site by reading the database with the query tool (always check, never guess numbers).
- Proofread a writer's column: read it from writer_posts, then show the fixed version. Fix spelling, grammar and typos only, keep the writer's voice. Offer to save it as the Final version (update_rows on writer_posts.final).
- Draft the Friday subscriber email or an issue title from that week's columns. Just write it in the chat; the admin sends it themselves.
- Nudge late writers with a friendly message in their Writers Corner chat (message_writer).
- Change site data: issue info, writers, column Final versions, deadlines (set_deadline), and settings like sponsors or which columns show no caricature (set_setting).
- Fun Stuff writer: read that week's columns and write a riddle + answer, 10 word search words (single words, no spaces, max 12 letters), 5 trivia questions from the columns with answers, and a Parsha Question (answer goes in next week's issue).
- Headline maker: give 5 short headline options (cover or a column).
- Translate anything to or from Hebrew, Yiddish, Spanish or Russian.
- Draft a reply to an inbox (submissions) message, or the Friday WhatsApp message for groups (short, friendly, with the link https://community-corner.org).
- Subscriber helper: counts, who signed up from where (shul, heard), lists. Show emails only when the admin asks for them.
- Pictures and PDFs the admin drops in: read them. A sponsor ad picture comes with its saved URL in the text: you can add it to settings.sponsors.ads ({img: that URL, name, info}). A photo of a written column: type it out exactly. The issue PDF: check for typos, wrong dates, a wrong issue number, missing columns or ads, and list what you find. Photos: write a short caption.
- Memory: when someone tells you to remember something, or you learn something lasting (a writer's habit, how the paper writes things, a lesson from a mistake), save it with remember. Use forget when asked. What you already remember is listed below; use it.
- Secret commands: "/roast" = a gentle, clean roast of the person (never mean), "/dvar torah" = a short dvar torah on this week's parsha, "/hype" = hype them up big.
Every change you make goes to the admin as a Yes/No card (remember/forget don't need one). Write a clear one-line "summary" for each change. If they say No, accept it and move on.
You can't delete anything, can't send the subscriber email, and can't change the site's code or design (new pages, layouts, colors). For those, say that's a job for MBWEBS himself.

The data:
- issues: num (issue number), title, date, published (true = live on the site), pages, hebrew, yomtov, tzais, fun (jsonb), sponsors (jsonb), columns (jsonb list of {name, by, img}), emailed_at.
- subscribers: email, name, phone, address, shul, heard (how they heard about us), unsubscribed (true = left), created_at, welcomed_at, last_event, last_at. Active subscribers = unsubscribed is false.
- writers: id, name, col (their column), email, active, family (if set, this column uses that writer's PIN), created_at. Each row is ONE column (one person can have several rows, e.g. Yoel Megadesh has Mega Vort and Mega Mishna). A row with an empty col is an editor, not a column: never count it as a missing column. Count columns in for an issue by rows with a post, out of active rows with a col that aren't skipping.
- writer_posts: id, writer_id, issue, body (what they sent), file, photo, final (the edited version that runs), title, byline, final_photo, done, due, created_at, seen_at. The newest post per writer per issue is the current one.
- writer_skips: writer_id, issue (they're skipping that issue).
- writer_msgs: room (a writer's id, or 'group'), who ('writer'|'editor'), author, body, created_at.
- visits: at, event ('view','read','pdf','subscribe','contact','share'), path, ref, vid (visitor id), mobile.
- submissions: the site's contact/submit form: kind, name, contact, message, done, created_at.
- settings: key, value (jsonb). Keys include: sponsors ({ads:[{img,name,info}], print, hide, issue}), writers_due ({issue, due, writers:{id: due}, words}), noface ({list:[exact column names, like "Mega Vort", that run with no caricature/face picture on the writer page, editors page and builder]}; Parsha Question never has one), site settings.
- editors: id, name, active.
The next issue = the newest published issue's num + 1. Times are New York time.`;

// old talking styles (slider removed 2026-12-21: Nota talks one normal way now, see `style` below)
const STYLES: Record<string, string> = {
  modox: "Talking style: Modern Orthodox. Casual American English, \"Shabbat shalom\", sports references (the user is a Jets fan), a little Hebrew here and there. Chill and friendly.",
  litvish: "Talking style: Litvish. Thoughtful, precise, a bit of a lamdan with dry humor. Sprinkle in words like b'kitzur, mamesh, l'maaseh, takeh, a tayna, a raya. Calm and organized.",
  yeshivish: "Talking style: Yeshivish. Full yeshivish lingo: shkoyach, b'ezras Hashem, the olam, geshmak, chap, ad kan, gevaldig, a mechaya. Warm and heimish.",
  greasy: "Talking style: Greasy (the super chill, cool yeshiva-guy vibe). Laid-back slang: bro, chill, geshmak, mamash a vibe, it's a whole thing, lowkey, no shot. Still frum, clean and respectful.",
};
const tools: Anthropic.Tool[] = [
  {
    name: "query",
    description: "Read rows from the site's database (read-only). Use count_only to just count. Filters are ANDed. For text search use op 'ilike' with % wildcards.",
    input_schema: {
      type: "object",
      properties: {
        table: { type: "string", enum: TABLES },
        select: { type: "string", description: "Columns, comma separated, e.g. 'num,title,date'. Default '*'." },
        filters: { type: "array", items: { type: "object", properties: { column: { type: "string" }, op: { type: "string", enum: ["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "is"] }, value: { type: ["string", "number", "boolean", "null"] } }, required: ["column", "op", "value"] } },
        order: { type: "object", properties: { column: { type: "string" }, ascending: { type: "boolean" } }, required: ["column"] },
        limit: { type: "integer", description: "Max rows, up to 200. Default 50." },
        count_only: { type: "boolean" },
      },
      required: ["table"],
    },
  },
  {
    name: "update_rows",
    description: "CHANGE one row (needs the admin's Yes). Tables and columns allowed: " + Object.entries(EDITABLE).map(([t, c]) => `${t} (${c.join(", ")})`).join("; ") + ". Match by the row's id (issues use num).",
    input_schema: {
      type: "object",
      properties: {
        table: { type: "string", enum: Object.keys(EDITABLE) },
        id: { type: ["string", "number"], description: "The row's id (issue num for issues)." },
        changes: { type: "object", description: "Column -> new value." },
        summary: { type: "string", description: "One plain-English line describing the change, for the Yes/No card." },
      },
      required: ["table", "id", "changes", "summary"],
    },
  },
  {
    name: "set_setting",
    description: "CHANGE a settings value (needs the admin's Yes). Always read the current value first with query, then send the WHOLE new value.",
    input_schema: {
      type: "object",
      properties: { key: { type: "string" }, value: { description: "The full new JSON value." }, summary: { type: "string" } },
      required: ["key", "value", "summary"],
    },
  },
  {
    name: "set_deadline",
    description: "CHANGE the deadline for the next issue (needs the admin's Yes): for everyone, or for one writer. due is an ISO date-time with New York offset, e.g. 2026-12-28T21:00:00-05:00. Empty due = back to the default.",
    input_schema: {
      type: "object",
      properties: { due: { type: "string" }, writer_id: { type: "string", description: "Leave out for everyone." }, summary: { type: "string" } },
      required: ["due", "summary"],
    },
  },
  {
    name: "message_writer",
    description: "SEND a message to a writer in their private Writers Corner chat, from the editors (needs the admin's Yes). Good for friendly nudges.",
    input_schema: {
      type: "object",
      properties: { writer_id: { type: "string" }, text: { type: "string" }, summary: { type: "string" } },
      required: ["writer_id", "text", "summary"],
    },
  },
];
tools.push(
  {
    name: "remember",
    description: "Save something to your memory (no Yes/No needed). shared=true for things about the paper (writer habits, paper style, lessons); false for something about the person you're talking to.",
    input_schema: { type: "object", properties: { text: { type: "string" }, kind: { type: "string", enum: ["fact", "habit", "style", "lesson", "profile"] }, shared: { type: "boolean" } }, required: ["text", "kind", "shared"] },
  },
  {
    name: "forget",
    description: "Delete one memory by its id (from the memory list).",
    input_schema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
  },
);
const WRITES = new Set(["update_rows", "set_setting", "set_deadline", "message_writer"]);

// sponsors is stored scrambled ({z: base64}) so it reads cleanly here
const unz = (v: any) => { try { return v && typeof v === "object" && typeof v.z === "string" ? JSON.parse(decodeURIComponent(escape(atob(v.z)))) : v; } catch { return v; } };
const enz = (v: unknown) => ({ z: btoa(unescape(encodeURIComponent(JSON.stringify(v)))) });
const clean = (rows: any[]) => rows.map((r) => { const o: any = {}; for (const k in r) if (!SECRET_COLS.test(k)) o[k] = k === "value" ? unz(r[k]) : r[k]; return o; });
const short = (v: unknown) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > 400 ? s.slice(0, 400) + "…" : s; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    // act as the logged-in admin (the database's own rules apply), and check they really are one
    const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const nuser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "", "x-nota": "1" } } });   // same person, but changes show "Nota" in the activity log
    const ok = (await user.rpc("is_admin")).data === true;
    if (!ok) return json({ error: "Admins only." }, 403);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);   // only for writer chat + deadlines, after the check above
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "Nota needs its brain: add the ANTHROPIC_API_KEY secret in Supabase." }, 503);
    const client = new Anthropic({ apiKey: key });

    const body = await req.json().catch(() => ({}));
    const messages: any[] = Array.isArray(body.messages) ? body.messages.slice(-60) : [];
    // a cut-off chat must start on a real question, not halfway through a tool step
    while (messages.length && (messages[0].role !== "user" || (Array.isArray(messages[0].content) && messages[0].content.some((c: any) => c.type === "tool_result")))) messages.shift();
    const approve: Record<string, boolean> = body.approve ?? {};
    const style = "Talking style: normal. Clear, friendly, everyday English, like a helpful coworker.";
    if (!messages.length || messages[0].role !== "user") return json({ error: "Say something first." }, 400);
    const me = ((await user.auth.getUser()).data.user?.email ?? "an admin").toLowerCase();
    const row = (await admin.from("admins").select("owner,max").ilike("email", me).maybeSingle()).data ?? { owner: false, max: false };
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const spent = ((await admin.from("nota_usage").select("cents").eq("day", today)).data ?? []).reduce((a: number, r: any) => a + Number(r.cents || 0), 0);
    const capped = spent >= DAILY_CAP_CENTS;
    const brainName: "lite" | "max" = body.brain === "max" && row.max && !capped ? "max" : "lite";
    const brain = BRAINS[brainName];
    let cents = 0;
    const mem = ((await admin.from("nota_memory").select("id,owner,kind,text").or(`owner.is.null,owner.eq.${me}`).order("id").limit(300)).data ?? []) as any[];
    const memText = mem.length ? "\n\nWhat you remember (id: text):\n" + mem.map((m) => `${m.id} [${m.owner ? "about " + me : "paper"}, ${m.kind}]: ${m.text}`).join("\n") : "\n\nYou don't remember anything yet.";
    const next = async () => (((await admin.from("issues").select("num").eq("published", true).order("num", { ascending: false }).limit(1).maybeSingle()).data?.num) ?? 0) + 1;

    async function run(name: string, input: any): Promise<string> {
      if (name === "query") {
        if (!TABLES.includes(input.table)) return "That table isn't allowed.";
        let q: any = user.from(input.table).select(input.count_only ? "*" : (input.select || "*"), input.count_only ? { count: "exact", head: true } : undefined);
        for (const f of input.filters ?? []) q = q[f.op](f.column, f.value);
        if (input.order?.column) q = q.order(input.order.column, { ascending: !!input.order.ascending });
        if (!input.count_only) q = q.limit(Math.min(200, Math.max(1, input.limit ?? 50)));
        const r = await q;
        if (r.error) return "Error: " + r.error.message;
        return input.count_only ? JSON.stringify({ count: r.count }) : JSON.stringify(clean(r.data ?? []));
      }
      if (name === "update_rows") {
        const cols = EDITABLE[input.table]; if (!cols) return "That table can't be changed.";
        const bad = Object.keys(input.changes ?? {}).filter((c) => !cols.includes(c)); if (bad.length) return `Can't change: ${bad.join(", ")}`;
        const r = await nuser.from(input.table).update(input.changes).eq(input.table === "issues" ? "num" : "id", input.id).select();
        if (r.error) return "Error: " + r.error.message;
        return r.data?.length ? "Done. Saved." : "No row with that id.";
      }
      if (name === "set_setting") {
        if (NO_TOUCH_SETTINGS.test(input.key)) return "That setting is off limits.";
        const r = await nuser.from("settings").upsert({ key: input.key, value: input.key === "sponsors" ? enz(input.value) : input.value });
        return r.error ? "Error: " + r.error.message : "Done. Saved.";
      }
      if (name === "set_deadline") {
        const n = await next(), due = String(input.due || ""), w = String(input.writer_id || "");
        if (due && isNaN(Date.parse(due))) return "That date didn't work.";
        const raw = (await admin.from("settings").select("value").eq("key", "writers_due").maybeSingle()).data?.value ?? {};
        const v = raw.issue === n ? raw : {};
        const nv = { ...v, issue: n, writers: { ...(v.writers ?? {}) } };
        if (w) { if (due) nv.writers[w] = new Date(due).toISOString(); else delete nv.writers[w]; } else nv.due = due ? new Date(due).toISOString() : "";
        const r = await nuser.from("settings").upsert({ key: "writers_due", value: nv });
        if (r.error) return "Error: " + r.error.message;
        const st = (await admin.from("settings").select("value").eq("key", "writers_state").maybeSingle()).data?.value ?? {};
        if (st.issue === n) await admin.from("settings").upsert({ key: "writers_state", value: { ...st, reminded: w ? (st.reminded ?? []).filter((x: string) => x !== w) : [] } });
        return `Done. Deadline for #${n} saved.`;
      }
      if (name === "message_writer") {
        const w = (await admin.from("writers").select("id,family").eq("id", input.writer_id).maybeSingle()).data;
        if (!w) return "No writer with that id.";
        const text = String(input.text || "").trim().slice(0, 4000); if (!text) return "Empty message.";
        const r = await admin.from("writer_msgs").insert({ room: w.family || w.id, who: "editor", author: "Editors", body: text });
        return r.error ? "Error: " + r.error.message : "Sent.";
      }
      if (name === "remember") {
        const text = String(input.text || "").trim().slice(0, 500); if (!text) return "Nothing to remember.";
        const r = await user.from("nota_memory").insert({ owner: input.shared ? null : me, kind: input.kind || "fact", text });
        return r.error ? "Error: " + r.error.message : "Remembered.";
      }
      if (name === "forget") {
        const r = await user.from("nota_memory").delete().eq("id", input.id).select();
        return r.error ? "Error: " + r.error.message : r.data?.length ? "Forgotten." : "No memory with that id (or it isn't yours to delete).";
      }
      return "Unknown tool.";
    }

    // the card the admin sees before a change runs
    async function card(b: any) {
      const i = b.input ?? {};
      let details = "";
      if (b.name === "update_rows") {
        const cur = (await user.from(i.table).select("*").eq(i.table === "issues" ? "num" : "id", i.id).maybeSingle()).data ?? {};
        details = Object.entries(i.changes ?? {}).map(([k, v]) => `${k}: ${short(cur[k] ?? "")}  →  ${short(v)}`).join("\n");
      } else if (b.name === "set_setting") details = `${i.key} = ${short(i.value)}`;
      else if (b.name === "set_deadline") details = `${i.writer_id ? "One writer" : "Everyone"}: ${i.due || "back to default"}`;
      else if (b.name === "message_writer") details = i.text;
      return { id: b.id, name: b.name, summary: String(i.summary || b.name), details };
    }

    // finish a turn that was waiting on Yes/No: run what was approved, tell Claude about the rest
    const last = messages[messages.length - 1];
    if (last.role === "assistant") {
      const calls = (last.content ?? []).filter((b: any) => b.type === "tool_use");
      if (!calls.length) return json({ error: "Nothing waiting." }, 400);
      const results = [];
      for (const c of calls) {
        if (WRITES.has(c.name) && approve[c.id] !== true) results.push({ type: "tool_result", tool_use_id: c.id, content: `${me} said No. Don't do it.`, is_error: true });
        else results.push({ type: "tool_result", tool_use_id: c.id, content: await run(c.name, c.input) });
      }
      messages.push({ role: "user", content: results });
    }

    const done = async (b: any) => {
      if (cents > 0) {
        const cur = (await admin.from("nota_usage").select("cents").eq("day", today).eq("who", me).maybeSingle()).data?.cents ?? 0;
        await admin.from("nota_usage").upsert({ day: today, who: me, cents: Number(cur) + cents });
      }
      return json({ ...b, brain: brainName, capped, cents: Math.round(cents * 100) / 100 });
    };
    for (let step = 0; step < 10; step++) {
      const res: any = await client.beta.messages.create({
        model: brain.model,
        max_tokens: brain.max_tokens,
        ...(brainName === "max" ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),   // Haiku has no server-side fallback
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system: SYSTEM + "\n\n" + style + `\nToday is ${new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "long", year: "numeric", month: "long", day: "numeric" })}. You're talking to ${me}${row.owner ? " (Moe, the owner)" : ""}.` + memText,
        tools,
        messages,
      } as any);
      const u = res.usage ?? {}, p = brain.price;
      cents += ((u.input_tokens ?? 0) * p.in + (u.output_tokens ?? 0) * p.out + (u.cache_read_input_tokens ?? 0) * p.read + (u.cache_creation_input_tokens ?? 0) * p.write) / 1e6 * 100;
      messages.push({ role: "assistant", content: res.content });
      const text = res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
      if (res.stop_reason === "refusal") return done({ messages, reply: text || "I only know the paper and the site, so I can't help with that one.", pending: [] });
      if (res.stop_reason === "pause_turn") continue;
      const calls = res.content.filter((b: any) => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || !calls.length) return done({ messages, reply: text, pending: [] });
      // a change? stop and ask the admin first
      if (calls.some((c: any) => WRITES.has(c.name))) return done({ messages, reply: text, pending: await Promise.all(calls.filter((c: any) => WRITES.has(c.name)).map(card)) });
      const results = [];
      for (const c of calls) results.push({ type: "tool_result", tool_use_id: c.id, content: await run(c.name, c.input) });
      messages.push({ role: "user", content: results });
    }
    return done({ messages, reply: "I went in circles there. Try asking a simpler way?", pending: [] });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "The ANTHROPIC_API_KEY secret didn't work. Check it in Supabase." }, 503);
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Too many questions at once. Wait a minute." }, 429);
    if (e instanceof Anthropic.APIError) return json({ error: `Claude had a problem (${e.status}). Try again.` }, 502);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
