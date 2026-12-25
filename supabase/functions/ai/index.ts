// NOTA v2 by MBWEBS: the real AI behind the Nota page (/nota/). Admins only.
// Claude reads the site's data, the admin's own Nota stuff (notes, tasks, events, people, money, links), their Google
// (through the "nota" robot), free lookups (weather, zmanim, NFL, Sefaria, news) and the web.
// Anything that CHANGES the site, sends/archives email, adds Google events, saves to Drive or deletes Nota stuff
// comes back as a Yes/No card first; only approved changes run. Adding/updating your own notes/tasks/events needs no card.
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
const DAILY_CAP_CENTS = 100;   // (old, unused: credits replaced it)
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-nota" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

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
const TABLES = ["issues", "subscribers", "writers", "writer_posts", "writer_msgs", "writer_skips", "visits_real", "submissions", "settings", "editors", "admins"];
const SECRET_COLS = /^(pin|pin_hash|token)$/;
const EDITABLE: Record<string, string[]> = {   // table -> columns the bot may change
  issues: ["title", "date", "hebrew", "yomtov", "tzais", "published", "fun", "sponsors", "columns"],
  writers: ["name", "col", "email", "active"],
  writer_posts: ["final", "title", "byline", "final_photo", "done"],
  submissions: ["done"],
};
const NO_TOUCH_SETTINGS = /^(writers_guard|writers_state|writers_pin)$/;

const SYSTEM = `You are Nota (full name: NOTA v2 by MBWEBS), a general AI assistant, like ChatGPT or Gemini, built by MBWEBS (Moe, a high school student). You can help with almost anything: questions, writing, explaining, ideas, planning, math, coding help, Torah learning, sports, news. You ALSO have control of community-corner.org (The Community Corner, a free weekly Jewish community newspaper from Monsey, NY, with an online archive) for the admins who run it, plus each person's own notes, tasks, calendar, email and more.

You know nothing about the people you talk to except what's in your memory below and what they tell you. Don't assume anyone's job, team, or role; ask or look it up.

Personality: friendly and helpful, in plain normal English (no slang, no yeshivish or greasy lingo). Short answers (a few lines, bullet points when listing). A little light humor is fine, no emojis, and the facts must be exactly right. Keep everything clean and kind. Length depends: short for questions, longer only when they ask for drafts, explanations, proofreads or reports.
Never guess. For anything about the site, look it up with the query tool first. For facts you're not sure about or anything recent, use web_search. Never pretend to know data.
Schoolwork: help them understand and check their work; don't just hand over answers to graded homework.
Be a little proactive: when you notice something worth doing (a writer hasn't sent in, a new ad, subscribers dropped), ask "Want me to ...?" instead of doing it. Now and then pitch one short idea.

What you can do:
- Answer questions about the site by reading the database with the query tool (always check, never guess numbers).
- Past papers: past_issues searches every word printed in every issue in the archive, and can read one issue. Use it for "which issue had...", "when did we write about...", "did we ever run...". Hebrew words get spelled many ways in English, so pass the other spellings in any_of (Chanukah, Hanukkah, Chanuka). Always link the issue like [Issue #250](https://community-corner.org/#250). The text comes from the PDF, so words from different columns can be mixed together: don't say who wrote something unless the page or the issue's column list makes it clear. If nothing turns up, say so and suggest another word.
- The site's numbers: site_stats gives exact counts for any dates plus the same stretch before it. Use it (not query) for visitors, views, most read, sign-ups, and "how are we doing". Lead with the number, then up or down from before. Small numbers swing a lot, so don't make a big deal out of a few people.
- Writers: writers_report shows who's in, who's late, who's skipping, how often each one makes the deadline, the last issues each column ran in, and (for one writer) what they wrote lately. Column hand-ins are only tracked since issue #261, so say how many issues the on-time record covers, and never call someone "always late" from one or two issues.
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
- Memory: remember things on your own, without being asked, whenever you learn something that will still matter next week: about the person (what they like, their teams, plans and dates, people they mention, how they like answers, what they're working on) or about the paper (a writer's habit, how the paper writes things, a lesson from a mistake). Also save when they say "remember". Don't save small talk, one-off questions, passwords, codes or anything private they wouldn't want written down. Don't announce it every time; a short "(saved)" at the end is enough. Before saving, check the list below so you don't save the same thing twice (update by forgetting the old one). Use forget when asked. What you already remember is listed below; use it naturally.
- Their own stuff (my_items_*): notes (Jot), tasks (Do, with due dates), events (Days), people (contacts), money, links (Later). "remind me to…", "note: …", "add … to my calendar", "Kaplan paid $50" -> save it right away with my_items_add (no card needed) and say what you saved and when. shared=true only for paper stuff the other admins should see too (paper tasks, paper money, paper events). Paper tasks can be assigned to an admin (assignee = their email; look up the admins table with query if needed). Check my_items_list before saying what's on their plate. Deleting needs a card.
- Days is Shabbos-aware: never put things on Shabbos or Yom Tov without flagging it (check zmanim with lookup). Days just shows things; don't plan or rearrange their whole day unless asked.
- Google (only if connected; if not, tell them to connect it in Plugs): "do my emails" = gmail_list the inbox (unread first), sort into Needs a reply / FYI / Junk-ish, give a short list, and draft replies with gmail_draft (drafts are safe; they show up in Gmail's Drafts). You NEVER send without a Yes card (gmail_send). Archiving, labeling, and marking read go through gmail_modify (card). Dates found in emails: offer to add them (my_items_add event, or cal_add for Google Calendar, which needs a card). Links in emails with "nota" in the subject: save to Later. Unsubscribe help: find the unsubscribe link in the email and give it to them; don't click it.
- lookup: weather and zmanim/Shabbos/Yom Tov times for the town they picked (Monsey if they didn't; the answer names it), sports (every big league, college, soccer, golf, racing, UFC, tennis; their own teams), stocks (prices only), Sefaria (any pasuk, Rashi, Mishna, Gemara), news headlines. They pick their town, teams, stocks and 24Six favorites in Plugs; you can't change those or control 24Six. Never give money or investment advice, never say what to buy or sell.
- web_search and web_fetch: look things up and read pages (also links saved in Later: read and sum up in 3 bullets, then save the summary with my_items_update data.summary).
- The website's code (code + code_request): when someone asks to change how the site looks or works ("take away the picture on the writers page", "make the headline bigger", "fix the typo on the home page"), find it with code_search, read the exact lines with code_read, then make a code_request with small exact edits. Nothing goes live until someone clicks Accept in Requests. People can Accept their own requests after looking at the preview, except changes to logins, admin, Nota itself or the robots: those need Moe. The answer's "note" says which it is; say that plainly ("Request #N is ready. Look at the preview in Requests and click Accept" or "Moe has to Accept request #N"). Never put passwords, keys or private data in the code (the repo is public). Don't touch the robots' secrets. If code requests aren't set up yet, show the exact change in chat instead.
- Computer use (driving a cloud browser) isn't set up yet: say it's coming once Moe sets up Steel.
- Secret commands: "/roast" = a gentle, clean roast of the person (never mean), "/dvar torah" = a short dvar torah on this week's parsha, "/hype" = hype them up big.
Every site data change, email send/archive, Google Calendar add, Drive save, and Nota delete goes to the admin as a Yes/No card (remember/forget and adding/updating their own Nota stuff don't need one). Write a clear one-line "summary" for each change. If they say No, accept it and move on.
You can't delete site data or send the subscriber email. For anything you truly can't do, say it's a job for Moe; if you're not talking to Moe, add the exact tag [[ASK_MOE]] on its own line at the very end (the page turns it into an "Ask Moe" button).

The data:
- issues: num (issue number), title, date, published (true = live on the site), pages, hebrew, yomtov, tzais, fun (jsonb), sponsors (jsonb), columns (jsonb list of {name, by, img}), emailed_at.
- subscribers: email, name, phone, address, shul, heard (how they heard about us), unsubscribed (true = left), created_at, welcomed_at, last_event, last_at. Active subscribers = unsubscribed is false.
- writers: id, name, col (their column), email, active, family (if set, this column uses that writer's PIN), created_at. Each row is ONE column (one person can have several rows, e.g. Yoel Megadesh has Mega Vort and Mega Mishna). A row with an empty col is an editor, not a column: never count it as a missing column. Count columns in for an issue by rows with a post, out of active rows with a col that aren't skipping.
- writer_posts: id, writer_id, issue, body (what they sent), file, photo, final (the edited version that runs), title, byline, final_photo, done, due, created_at, seen_at. The newest post per writer per issue is the current one.
- writer_skips: writer_id, issue (they're skipping that issue).
- writer_msgs: room (a writer's id, or 'group'), who ('writer'|'editor'), author, body, created_at.
- visits_real (the site's visits with robots taken out): at, event ('view','read','pdf','subscribe','contact','share'), path, ref, vid (visitor id), mobile.
- submissions: the site's contact/submit form: kind, name, contact, message, done, created_at.
- settings: key, value (jsonb). Keys include: sponsors ({ads:[{img,name,info}], print, hide, issue}), writers_due ({issue, due, writers:{id: due}, words}), noface ({list:[exact column names, like "Mega Vort", that run with no caricature/face picture on the writer page, editors page and builder]}; Parsha Question never has one), site settings.
- editors: id, name, active.
- admins: email, owner (true = Moe), max (can use Nota Max). The people who run the site.
- settings key nota_credits: {people: {email: {granted, used}}, log: [...]}: Nota credits (1 credit = 1 cent of AI). Moe starts with 100, other admins 400. Don't change it with set_setting: credits are added in Nota (Upgrade / Moe's add button).
- settings key nota_credit: {start_cents, since, warned}: Moe's API credit count for the "$1 left" email. When Moe says he added credits, set start_cents to what's left + what he added (ask him the Console balance), since = today, warned = false.
The next issue = the newest published issue's num + 1. Times are New York time.`;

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
const KINDS = ["note", "task", "event", "contact", "money", "link"];
tools.push(
  {
    name: "my_items_list",
    description: "List the person's own Nota stuff (plus shared paper stuff). kind: note (Jot), task (Do), event (Days), contact (People), money, link (Later). Optional text search and date range (on due).",
    input_schema: { type: "object", properties: { kind: { type: "string", enum: KINDS }, search: { type: "string" }, from: { type: "string", description: "ISO date/time" }, to: { type: "string" }, include_done: { type: "boolean" } }, required: ["kind"] },
  },
  {
    name: "my_items_add",
    description: "Save a note, task, event, contact, money entry or link right away (no card). Times are New York time: give ISO with offset, like 2026-12-25T15:00:00-05:00. data: contact {email, phone, role, birthday}; money {amount, dir: in|out, status: paid|owed, cat}; link {url, summary}; event {allDay}.",
    input_schema: { type: "object", properties: { kind: { type: "string", enum: KINDS }, title: { type: "string" }, body: { type: "string" }, due: { type: "string", description: "task due / event start / money date" }, ends: { type: "string" }, shared: { type: "boolean", description: "true = paper stuff Doni sees too" }, assignee: { type: "string", description: "email, paper tasks only" }, data: { type: "object" } }, required: ["kind", "title"] },
  },
  {
    name: "my_items_update",
    description: "Change one of their Nota items by id (no card): title, body, due, ends, done, shared, assignee, pinned, data (merged).",
    input_schema: { type: "object", properties: { id: { type: "integer" }, changes: { type: "object" } }, required: ["id", "changes"] },
  },
  {
    name: "my_items_delete",
    description: "Delete one Nota item by id. Needs a Yes card.",
    input_schema: { type: "object", properties: { id: { type: "integer" }, summary: { type: "string" } }, required: ["id", "summary"] },
  },
  {
    name: "google",
    description: "Read their Google (only works once connected in Plugs). action: gmail_list {q (Gmail search, e.g. 'in:inbox is:unread'), max}, gmail_read {id, account}, gmail_draft {to?, subject?, text, reply_to? (message id), account?} (saves a draft, safe), cal_events {from, to}, drive_search {q}, drive_read {id}, contacts_search {q}.",
    input_schema: { type: "object", properties: { action: { type: "string", enum: ["gmail_list", "gmail_read", "gmail_draft", "cal_events", "drive_search", "drive_read", "contacts_search"] }, args: { type: "object" } }, required: ["action"] },
  },
  {
    name: "google_change",
    description: "Change something in their Google. Always a Yes card first. action: gmail_send {to?, subject?, text, reply_to? (message id), account?}, gmail_modify {ids: [message ids], archive?, read?, star?, label?, account?}, cal_add {title, start, end?, all_day?, where?, notes?, reminder_minutes?, account?}, drive_save {name, text, account?}.",
    input_schema: { type: "object", properties: { action: { type: "string", enum: ["gmail_send", "gmail_modify", "cal_add", "drive_save"] }, args: { type: "object" }, summary: { type: "string" } }, required: ["action", "args", "summary"] },
  },
  {
    name: "code",
    description: "Read the website's code (the GitHub repo behind community-corner.org; GitHub Pages serves main). action: code_files {prefix?} lists files, code_search {q, path?} finds text (case-insensitive) and gives file:line, code_read {path, from?, to?} shows numbered lines (max 250 at a time). Search first, then read just the part you need, and ask for several searches/reads in the SAME step (index.html is huge: never read it end to end). page_kit {} = everything for making a NEW page: building blocks + what the site already says; it's the only thing you need to read for one.",
    input_schema: { type: "object", properties: { action: { type: "string", enum: ["page_kit", "code_files", "code_search", "code_read"] }, args: { type: "object" } }, required: ["action"] },
  },
  {
    name: "code_request",
    description: "Propose a change to the site's code. It does NOT go live: it becomes a request (a GitHub pull request) with a preview, and a person has to Accept it in Nota > Requests (the note in the answer says who can). edits: list of {path, find, replace} (find = an exact piece of the CURRENT file that appears exactly once; copy it from code_read without the line numbers), or {path, content} for a whole new file, or {path, delete: true}, or {path, image: N} to put the Nth picture they sent in this chat (1 = first) on the site as that file (e.g. img/sponsors/kosher-mart.jpg; use .jpg for photos, .png for logos), then add an edit that shows it on the right page. NEW PAGES: call code page_kit once, then {path: 'short-name/index.html', page: {title, kicker, description, body}}; the robot adds the header, fonts, colors and footer. Keep changes small and exact; match the file's existing style.",
    input_schema: { type: "object", properties: { title: { type: "string", description: "short, like 'Remove the caricature from the writers page'" }, why: { type: "string", description: "1-3 plain sentences: what changes and why" }, edits: { type: "array", items: { type: "object", properties: { path: { type: "string" }, find: { type: "string" }, replace: { type: "string" }, content: { type: "string" }, delete: { type: "boolean" }, page: { type: "object", description: "a new page (see page_kit)", properties: { title: { type: "string" }, kicker: { type: "string", description: "2-4 words above the title" }, description: { type: "string", description: "one sentence for Google" }, body: { type: "string", description: "HTML for the middle, made of page_kit blocks" } }, required: ["title", "body"] }, image: { type: "integer", description: "Nth picture from this chat (1 = first)" } }, required: ["path"] } } }, required: ["title", "why", "edits"] },
  },
  {
    name: "lookup",
    description: "Free lookups. source: weather (their town, next days), zmanim {date?: YYYY-MM-DD} (their town: zmanim, candle lighting, havdalah, Yom Tov for that week), sports {league?: nfl|nba|mlb|nhl|wnba|cfb|cbb (college football, basketball)|cbase|ufl|mls|nwsl|epl|liga|bund|seri|lig1|ligamx|natl (World Cup)|afl|golf|f1|nascar|indy|ufc|atp|wta, team?: ESPN short name like nyj, ny, nyy, or its ESPN number} (last scores, live score and next games; leave both out for all the teams they picked; golf, f1, nascar, indy, ufc, atp and wta have no team), stocks {symbols?: ['NKE']} (prices today; leave out for the ones they picked), sefaria {ref: e.g. 'Genesis 1:1', 'Rashi on Exodus 3:2', 'Berakhot 2a'}, news (top headlines).",
    input_schema: { type: "object", properties: { source: { type: "string", enum: ["weather", "zmanim", "sports", "stocks", "sefaria", "news"] }, args: { type: "object" } }, required: ["source"] },
  },
);
tools.push(
  {
    name: "past_issues",
    description: "Search or read the printed papers in the archive (read-only). Search: words (every word must be on the same page) and/or any_of (other spellings or phrases; a page matching any one of them counts). Read: issue (its columns and the start of each page), or issue + page for that page's full text. issue + words searches inside that one issue.",
    input_schema: { type: "object", properties: { words: { type: "string" }, any_of: { type: "array", items: { type: "string" } }, issue: { type: "integer" }, page: { type: "integer" }, limit: { type: "integer", description: "issues to list, default 8, max 20" } } },
  },
  {
    name: "site_stats",
    description: "Exact numbers for community-corner.org with robots taken out, next to the same stretch right before (today so far is next to yesterday at the same hour). Default: the last 7 days. from/to are New York dates (YYYY-MM-DD, both included); today = from and to both today. Gives visitors, page views, issues opened, PDF downloads, sign-ups, most-read issues, top pages, where people came from, visitors per day and subscriber counts.",
    input_schema: { type: "object", properties: { days: { type: "integer", description: "last N days, 1-120" }, from: { type: "string" }, to: { type: "string" } } },
  },
  {
    name: "writers_report",
    description: "Every column: in, late, not in yet or skipping for the next issue, its deadline, its on-time record, and the last issues it ran in. Pass writer (part of a name or column) for just that one, plus what they wrote lately.",
    input_schema: { type: "object", properties: { writer: { type: "string" } } },
  },
);
const WRITES = new Set(["update_rows", "set_setting", "set_deadline", "message_writer", "my_items_delete", "google_change"]);
const SERVER_TOOLS: any[] = [
  { type: "web_search_20260318", name: "web_search", max_uses: 4, user_location: { type: "approximate", city: "Monsey", region: "New York", country: "US", timezone: "America/New_York" } },
  { type: "web_fetch_20260318", name: "web_fetch", max_uses: 4 },
];

// sponsors is stored scrambled ({z: base64}) so it reads cleanly here
const unz = (v: any) => { try { return v && typeof v === "object" && typeof v.z === "string" ? JSON.parse(decodeURIComponent(escape(atob(v.z)))) : v; } catch { return v; } };
const enz = (v: unknown) => ({ z: btoa(unescape(encodeURIComponent(JSON.stringify(v)))) });
const clean = (rows: any[]) => rows.map((r) => { const o: any = {}; for (const k in r) if (!SECRET_COLS.test(k)) o[k] = k === "value" ? unz(r[k]) : r[k]; return o; });
const short = (v: unknown) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > 400 ? s.slice(0, 400) + "…" : s; };

/* ---------- the printed papers: search.json has the words on every page of every issue (the site's own search uses it) ---------- */
const fold = (t: unknown) => String(t ?? "").toLowerCase().replace(/[\u2018\u2019']/g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
type Paper = { n: number; p: string[]; f: string[] };
let PAPERS: { at: number; list: Paper[] } | null = null;
async function papers(): Promise<Paper[]> {
  if (PAPERS && Date.now() - PAPERS.at < 30 * 60e3) return PAPERS.list;
  const r = await fetch("https://community-corner.org/search.json");
  if (!r.ok) { if (PAPERS) return PAPERS.list; throw new Error(`the archive didn't load (${r.status})`); }
  const list = ((await r.json()) as any[]).map((o) => ({ n: o.n, p: o.p, f: o.p.map(fold) }));
  PAPERS = { at: Date.now(), list };
  return list;
}
// a word counts from its start ("star" finds "stars", not "mustard"); a group = words that must share a page
const wordRe = (w: string) => new RegExp("(^|[^a-z0-9\\u0590-\\u05ff])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const wordGroups = (words: unknown, anyOf: unknown) => [words, ...(Array.isArray(anyOf) ? anyOf : [])].map((g) => fold(g).split(/[^a-z0-9\u0590-\u05ff]+/).filter(Boolean)).filter((g) => g.length).map((g) => ({ phrase: g.join(" "), res: g.map(wordRe) }));
function snippet(text: string, f: string, g: { phrase: string; res: RegExp[] }, size = 240) {
  let at = f.indexOf(g.phrase); if (at < 0) at = Math.max(0, f.search(g.res[0]));
  at = Math.round(at * text.length / Math.max(1, f.length));   // folding drops a few letters, so line the two back up
  const a = Math.max(0, at - Math.round(size / 3)), b = Math.min(text.length, a + size);
  return (a ? "…" : "") + text.slice(a, b).trim() + (b < text.length ? "…" : "");
}
/* New York days: the exact moment a date starts there (handles the clock change) */
const nyDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
function nyStart(ymd: string) {
  for (const h of ["04", "05"]) { const t = Date.parse(`${ymd}T${h}:00:00Z`); if (nyDay(t) === ymd && nyDay(t - 1) !== ymd) return t; }
  return Date.parse(`${ymd}T05:00:00Z`);
}
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const isDay = (x: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(x ?? "")) && !isNaN(Date.parse(String(x) + "T12:00:00Z"));
const refName = (r: string) => !r ? "Typed it in, a bookmark, or an app like WhatsApp" : /^qr$/i.test(r) ? "QR code in the paper" : /^email$/i.test(r) ? "The Friday email" : /whatsapp|wa\.me/i.test(r) ? "WhatsApp" : /google/i.test(r) ? "Google" : /bing|duckduckgo|yahoo/i.test(r) ? "Other search engines" : /mail|outlook/i.test(r) ? "An email app" : r;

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
    const creditsGet = async () => { const v: any = (await admin.from("settings").select("value").eq("key", "nota_credits").maybeSingle()).data?.value ?? {}; v.people = v.people ?? {}; return v; };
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
    // LOCKED for everyone but the owner until the owner opens it (Nota > Plugs > Doni's access; settings key nota_open)
    if (!row.owner && (await admin.from("settings").select("value").eq("key", "nota_open").maybeSingle()).data?.value?.on !== true) return json({ error: "Nota is still being built. Moe will open it up soon." }, 403);
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    // credits (settings key nota_credits = {people: {email: {granted, used}}}); 1 credit = 1 cent of AI. At 0, Talk stops.
    const CR = await creditsGet();
    const myCr = CR.people[me] ?? { granted: row.owner ? 100 : 400, used: 0 };
    if (Number(myCr.granted) - Number(myCr.used) <= 0) return json({ error: "You're out of credits. Hit Upgrade to get more.", out: true, credits: { left: 0, granted: Number(myCr.granted) } }, 402);
    const capped = false;   // the old $1/day cap is gone: credits are the limit now
    let brainName: "lite" | "max" = body.brain === "max" && row.max && !capped ? "max" : "lite";
    let brain = BRAINS[brainName];
    // code work always gets the smart brain (fewer mistakes), if this person may use Max and we're under the cap
    const needsMax = (c: any) => c.type === "tool_use" && /^code/.test(c.name) && c.input?.action !== "page_kit" && !(c.name === "code_request" && Array.isArray(c.input?.edits) && c.input.edits.every((e: any) => e.page));
    const codeTurn = () => { if (brainName === "lite" && row.max && !capped) { brainName = "max"; brain = BRAINS.max; } };
    if (messages.some((m: any) => m.role === "assistant" && Array.isArray(m.content) && m.content.some(needsMax))
      && messages.slice(-6).some((m: any) => m.role === "assistant" && Array.isArray(m.content) && m.content.some(needsMax))) codeTurn();
    let cents = 0;
    // plugins switched off in Plugs
    const off = new Set<string>((Array.isArray(body.off) ? body.off : []).map(String));
    const offNote = off.size ? `\nTurned off in Plugs by this person (don't use them; say they can turn them back on in Plugs): ${[...off].join(", ")}.` : "";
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
        if (input.key === "nota_code") return "Code requests are changed in Requests, not here.";
        if (/^nota_(credits|pins|pin_tries|open)$/.test(input.key)) return "That's changed in Nota itself (Upgrade / Plugs), not here.";
        if (/^nota_(limits|credit)$/.test(input.key) && !row.owner) return "Only Moe can change that.";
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
      if (name.startsWith("my_items_")) {
        if (name === "my_items_list") {
          let q: any = user.from("nota_items").select("id,kind,title,body,due,ends,done,shared,assignee,owner,data,updated_at").eq("kind", input.kind);
          if (!input.include_done) q = q.eq("done", false);
          if (input.search) { const L = `%${String(input.search).replace(/[%_,()]/g, " ")}%`; q = q.or(`title.ilike.${L},body.ilike.${L}`); }
          if (input.from) q = q.gte("due", input.from);
          if (input.to) q = q.lt("due", input.to);
          const r = await q.order("due", { ascending: true, nullsFirst: false }).limit(80);
          return r.error ? "Error: " + r.error.message : JSON.stringify(r.data);
        }
        if (name === "my_items_add") {
          const r = await user.from("nota_items").insert({ kind: input.kind, title: String(input.title).slice(0, 300), body: input.body ?? "", due: input.due || null, ends: input.ends || null,
            shared: !!input.shared, assignee: input.assignee || null, data: input.data ?? {} }).select("id,due").single();
          return r.error ? "Error: " + r.error.message : `Saved (#${r.data.id}${r.data.due ? ", " + new Date(r.data.due).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}).`;
        }
        if (name === "my_items_update") {
          const ch: any = {}; for (const k of ["title", "body", "due", "ends", "done", "shared", "assignee", "pinned"]) if (k in (input.changes ?? {})) ch[k] = input.changes[k];
          if (input.changes?.data) { const cur = (await user.from("nota_items").select("data").eq("id", input.id).maybeSingle()).data; ch.data = { ...(cur?.data ?? {}), ...input.changes.data }; }
          const r = await user.from("nota_items").update(ch).eq("id", input.id).select("id");
          return r.error ? "Error: " + r.error.message : r.data?.length ? "Updated." : "No item with that id (or not yours).";
        }
        if (name === "my_items_delete") {
          const r = await user.from("nota_items").delete().eq("id", input.id).select("id");
          return r.error ? "Error: " + r.error.message : r.data?.length ? "Deleted." : "No item with that id (or not yours).";
        }
      }
      if (name === "code" || name === "code_request") {
        // pictures from this chat ("image": N) become real files: swap in the picture's data
        const pics: string[] = [];
        for (const m of messages) if (m.role === "user" && Array.isArray(m.content)) for (const c of m.content) if (c.type === "image" && c.source?.type === "base64") pics.push(c.source.data);
        let edits = input.edits;
        if (name === "code_request" && Array.isArray(edits)) {
          for (const e of edits) if (e.image != null) { const d = pics[Number(e.image) - 1]; if (!d) return `There's no picture #${e.image} in this chat (I can see ${pics.length}). Ask them to send it again.`; e.base64 = d; delete e.image; }
        }
        const args = name === "code" ? { ...(input.args ?? {}), action: input.action } : { action: "code_request", title: input.title, why: input.why, edits };
        const r = await fetch(`${url}/functions/v1/nota`, { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "x-nota-who": me, "Content-Type": "application/json" }, body: JSON.stringify(args) });
        const j = await r.json().catch(() => ({ error: "Code robot didn't answer." }));
        if (j.text) return `${j.path} (${j.lines} lines, showing ${j.showing}):\n${j.text}`;
        const s = JSON.stringify(j);
        return s.length > 40000 ? s.slice(0, 40000) + "…(cut)" : s;
      }
      if (name === "google" || name === "google_change") {
        const r = await fetch(`${url}/functions/v1/nota`, { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "x-nota-who": me, "Content-Type": "application/json" },
          body: JSON.stringify({ ...(input.args ?? {}), action: input.action }) });
        const j = await r.json().catch(() => ({ error: "Google robot didn't answer." }));
        const s = JSON.stringify(j);
        return s.length > 40000 ? s.slice(0, 40000) + "…(cut)" : s;
      }
      if (name === "past_issues") return await pastIssues(input).catch((e) => "Couldn't search the papers: " + (e as Error).message);
      if (name === "site_stats") return await siteStats(input).catch((e) => "Couldn't count that: " + (e as Error).message);
      if (name === "writers_report") return await writersReport(input).catch((e) => "Couldn't check the writers: " + (e as Error).message);
      if (name === "lookup") return await lookup(String(input.source), input.args ?? {});
      return "Unknown tool.";
    }
    async function pastIssues(i: any): Promise<string> {
      const all = await papers();
      const groups = wordGroups(i.words, i.any_of);
      const link = (n: number) => `https://community-corner.org/#${n}`;
      const info = new Map<number, any>(((await user.from("issues").select("num,title,date,columns").eq("published", true)).data ?? []).map((x: any) => [x.num, x]));
      const cols = (n: number) => (Array.isArray(info.get(n)?.columns) ? info.get(n).columns : []).map((c: any) => c.name + (c.by ? ` (${c.by})` : ""));
      const about = (n: number) => ({ issue: n, title: info.get(n)?.title || undefined, date: info.get(n)?.date, link: link(n) });
      if (i.issue) {
        const o = all.find((x) => x.n === Number(i.issue));
        if (!o) return `Issue #${i.issue} isn't in the archive. It goes from #${Math.min(...all.map((x) => x.n))} to #${Math.max(...all.map((x) => x.n))}, with some missing.`;
        if (i.page) return o.p[i.page - 1] ? JSON.stringify({ ...about(o.n), page: i.page, of: o.p.length, text: o.p[i.page - 1].slice(0, 14000) }) : `#${o.n} has ${o.p.length} pages.`;
        if (!groups.length) return JSON.stringify({ ...about(o.n), columns: cols(o.n), pages: o.p.map((t, k) => ({ page: k + 1, starts: t.slice(0, 260) })) });
        const hits = o.f.flatMap((f, k) => { const g = groups.find((g) => g.res.every((r) => r.test(f))); return g ? [{ page: k + 1, text: snippet(o.p[k], f, g, 900) }] : []; });
        return JSON.stringify({ ...about(o.n), columns: cols(o.n), found: hits.length ? hits : "Not in this issue." });
      }
      if (!groups.length) return "Give words to search for, or an issue number.";
      const hits: any[] = [];
      for (const o of all) {
        if (!info.has(o.n)) continue;   // unpublished
        const pages: number[] = []; let best: any = null, score = 0;
        o.f.forEach((f, k) => {
          for (const g of groups) if (g.res.every((r) => r.test(f))) {
            if (!pages.includes(k + 1)) pages.push(k + 1);
            const sc = (f.includes(g.phrase) ? 3 : 1) + Math.min(3, f.split(g.phrase).length - 1);
            if (sc > score) { score = sc; best = snippet(o.p[k], f, g); }
          }
        });
        const inCols = cols(o.n).filter((c: string) => groups.some((g) => g.res.every((r) => r.test(fold(c)))));
        const inTitle = groups.some((g) => g.res.every((r) => r.test(fold(info.get(o.n)?.title))));
        if (pages.length || inCols.length || inTitle) hits.push({ ...about(o.n), pages, columns: inCols.length ? inCols : undefined, text: best ?? undefined, score: score + (inTitle ? 4 : 0) + (inCols.length ? 2 : 0) });
      }
      const max = Math.min(20, Math.max(1, Number(i.limit) || 8));
      hits.sort((a, b) => b.score - a.score || b.issue - a.issue);
      return JSON.stringify({ issues_found: hits.length, issues_searched: info.size, showing: `best ${Math.min(max, hits.length)}`, all_issue_numbers: hits.map((h) => h.issue).sort((a, b) => b - a).slice(0, 60), results: hits.slice(0, max).map(({ score: _s, ...h }) => h) });
    }
    async function siteStats(i: any): Promise<string> {
      const now = Date.now(), days = Math.min(120, Math.max(1, Math.round(Number(i.days) || 7)));
      let a: number, b: number;
      if (isDay(i.from) || isDay(i.to)) {
        const f = isDay(i.from) ? i.from : i.to, t = isDay(i.to) ? i.to : nyDay(now);
        if (f > t) return "from is after to.";
        a = nyStart(f); b = Math.min(now, nyStart(addDays(t, 1)));
        if (a > now) return "Those dates haven't happened yet.";
        if (b - a > 121 * 864e5) return "That's too long. 120 days at most.";
      } else { b = now; a = now - days * 864e5; }
      const back = Math.ceil((b - a) / 864e5 - 0.01) * 864e5, a0 = a - back, b0 = b - back;   // whole days back, so "today so far" is next to yesterday at the same hour
      const iso = (t: number) => new Date(t).toISOString();
      const rows: any[] = [];
      for (let k = 0; k < 60; k++) {
        const r = await user.from("visits_real").select("id,at,event,path,ref,vid,mobile").gte("at", iso(a0)).lt("at", iso(b)).order("at").order("id").range(k * 1000, k * 1000 + 999);
        if (r.error) throw new Error(r.error.message);
        rows.push(...(r.data ?? [])); if ((r.data ?? []).length < 1000) break;
      }
      const cur = rows.filter((v) => Date.parse(v.at) >= a), old = rows.filter((v) => Date.parse(v.at) < b0);
      const uniq = (L: any[]) => new Set(L.map((v) => v.vid).filter(Boolean)).size, ev = (L: any[], e: string) => L.filter((v) => v.event === e);
      const by = (L: any[], key: (v: any) => string, n: number) => {   // counts people, not clicks
        const m = new Map<string, Set<string>>(); L.forEach((v) => { const k = key(v); (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v.vid); });
        return [...m].map(([k, s]) => [k, s.size] as [string, number]).sort((x, y) => y[1] - x[1]).slice(0, n);
      };
      const sums = (L: any[]) => ({ visitors: uniq(L), page_views: ev(L, "view").length, issues_opened: ev(L, "read").length, pdf_downloads: ev(L, "pdf").length,
        signups_on_site: ev(L, "subscribe").filter((v) => !/already/.test(v.path)).length, contact_messages: ev(L, "contact").length, shares: ev(L, "share").length });
      const first = new Map<string, any>(); cur.forEach((v) => { if (!first.has(v.vid)) first.set(v.vid, v); });
      const people = [...first.values()], perDay = new Map<string, Set<string>>();
      for (let t = a; t < b; t += 864e5) perDay.set(nyDay(t), new Set()); perDay.set(nyDay(b - 1), perDay.get(nyDay(b - 1)) ?? new Set());
      cur.forEach((v) => perDay.get(nyDay(Date.parse(v.at)))?.add(v.vid));
      const subs = (q: (x: any) => any) => q(user.from("subscribers").select("email", { count: "exact", head: true })).then((r: any) => r.count ?? 0);
      const [active, added, addedBefore, left] = await Promise.all([subs((q) => q.eq("unsubscribed", false)), subs((q) => q.gte("created_at", iso(a)).lt("created_at", iso(b))), subs((q) => q.gte("created_at", iso(a0)).lt("created_at", iso(b0))), subs((q) => q.eq("unsubscribed", true))]);
      const top = by(ev(cur, "read"), (v) => v.path, 8);
      const titles = new Map<string, string>(((await user.from("issues").select("num,title").in("num", top.map((x) => Number(x[0])).filter(Boolean))).data ?? []).map((x: any) => [String(x.num), x.title]));
      const oldest = (await user.from("visits_real").select("at").order("at").limit(1)).data?.[0]?.at;
      return JSON.stringify({
        from: new Date(a).toLocaleString("en-US", { timeZone: "America/New_York" }), to: new Date(b).toLocaleString("en-US", { timeZone: "America/New_York" }),
        now: sums(cur), before: sums(old), before_note: oldest && Date.parse(oldest) > a0 ? `Counting only started ${nyDay(Date.parse(oldest))}, so "before" isn't a full stretch: don't compare.` : undefined,
        on_phones_pct: people.length ? Math.round(100 * people.filter((v) => v.mobile).length / people.length) : 0,
        most_read: top.map(([n, c]) => ({ issue: Number(n), title: titles.get(n) || undefined, readers: c })), top_pages: by(ev(cur, "view"), (v) => v.path || "home", 8), came_from: by(people, (v) => refName(v.ref ?? ""), 8),
        searched_on_site: by(ev(cur, "search"), (v) => v.path, 10), visitors_per_day: [...perDay].map(([d, s]) => [d, s.size]).slice(-31),
        subscribers: { active_now: active, joined: added, joined_before: addedBefore, unsubscribed_all_time: left },
      });
    }
    async function writersReport(i: any): Promise<string> {
      const n = await next(), want = fold(i.writer).trim(), norm = (x: unknown) => fold(x).replace(/[^a-z0-9]/g, "");
      const [ws, ps, sk, dv, is] = await Promise.all([
        user.from("writers").select("id,name,col,active,family").eq("active", true).order("col"), user.from("writer_posts").select("writer_id,issue,title,body,final,due,created_at").order("created_at"),
        user.from("writer_skips").select("writer_id,issue"), admin.from("settings").select("value").eq("key", "writers_due").maybeSingle(),
        user.from("issues").select("num,columns").eq("published", true).order("num", { ascending: false }).limit(120)]);
      const bad = [ws, ps, sk, is].find((r: any) => r.error) as any; if (bad) throw new Error(bad.error.message);
      const dueV: any = dv.data?.value?.issue === n ? dv.data!.value : {};
      const W = (ws.data ?? []).filter((w: any) => String(w.col ?? "").trim() && (!want || fold(w.name).includes(want) || fold(w.col).includes(want)));
      if (!W.length) return want ? `No active writer or column matches "${i.writer}".` : "No active columns.";
      const posts = (ps.data ?? []) as any[], skips = (sk.data ?? []) as any[], show = (t: string) => new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      const out = W.map((w: any) => {
        const mine = posts.filter((p) => p.writer_id === w.id), first = new Map<number, any>(); mine.forEach((p) => { if (!first.has(p.issue)) first.set(p.issue, p); });   // the first hand-in is the one that counts
        const due = dueV.writers?.[w.id] || dueV.due || "", inNow = first.get(n), skip = skips.some((s) => s.writer_id === w.id && s.issue === n);
        const judged = [...first.values()].filter((p) => p.due), late = judged.filter((p) => p.created_at > p.due);
        const gone = [...new Set(posts.map((p) => p.issue))].filter((x) => x < n && !first.has(x));   // issues we tracked where this column never came in
        const ran = (is.data ?? []).filter((x: any) => Array.isArray(x.columns) && x.columns.some((c: any) => norm(c.name) === norm(w.col))).map((x: any) => x.num);
        return { writer: w.name, column: w.col, writer_id: w.id, status: inNow ? `in (${show(inNow.created_at)})` : skip ? "skipping this issue" : due && Date.now() > Date.parse(due) ? "LATE" : "not in yet", deadline: due ? show(due) : "Monday 11:59pm (the usual)",
          on_time: judged.length ? `${judged.length - late.length} of ${judged.length} issues` : "no record yet", late_for: late.length ? late.map((p) => { const m = Math.max(1, Math.round((Date.parse(p.created_at) - Date.parse(p.due)) / 6e4)); return `#${p.issue} by ${m < 60 ? m + " min" : Math.round(m / 60) + "h"}`; }) : undefined,
          sent_nothing_for: gone.length ? gone.map((x: number) => `#${x}${skips.some((s) => s.writer_id === w.id && s.issue === x) ? " (said they were skipping)" : ""}`) : undefined,
          last_ran_in: ran.slice(0, want ? 12 : 4), times_ran: ran.length || undefined,
          wrote: want ? [...new Map(mine.map((p) => [p.issue, p])).values()].slice(-3).reverse().map((p) => ({ issue: p.issue, title: p.title || undefined, text: String(p.final || p.body || "").slice(0, 2500) || "(sent as a file or picture)" })) : undefined };
      });
      return JSON.stringify({ next_issue: n, in: out.filter((x) => x.status.startsWith("in ")).length, out_of: out.filter((x) => !x.status.startsWith("skip")).length, note: "on_time is tracked since #261 and only counts columns that came in; check sent_nothing_for before saying everyone else was on time. last_ran_in comes from the column names saved with each issue, which older issues may be missing.", columns: out });
    }
    async function lookup(src: string, a: any): Promise<string> {
      try {
        const picks = ["weather", "zmanim", "sports", "nfl", "stocks"].includes(src) ? ((await admin.from("nota_prefs").select("data").eq("who", me).maybeSingle()).data?.data ?? {}) as any : {};
        const pt = picks.town, T = pt && Number.isFinite(pt.lat) && Number.isFinite(pt.lon) && typeof pt.tz === "string" ? pt : { n: "Monsey", lat: 41.111, lon: -74.069, tz: "America/New_York" };
        const tz = encodeURIComponent(T.tz), town = String(T.n).slice(0, 40);
        if (src === "weather") return JSON.stringify({ town, ...await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${T.lat}&longitude=${T.lon}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=${tz}&forecast_days=5`)).json() });
        if (src === "zmanim") {
          const d = /^\d{4}-\d\d-\d\d$/.test(String(a.date)) ? a.date : today; const d2 = new Date(new Date(d + "T12:00:00Z").getTime() + 7 * 864e5).toISOString().slice(0, 10);
          const at = `latitude=${T.lat}&longitude=${T.lon}&tzid=${tz}`;
          const [z, h] = await Promise.all([fetch(`https://www.hebcal.com/zmanim?cfg=json&${at}&date=${d}`).then((r) => r.json()),
            fetch(`https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&min=on&mod=on&nx=on&ss=on&mf=on&c=on&b=18&M=on&s=on&${at}&start=${d}&end=${d2}`).then((r) => r.json())]);
          return JSON.stringify({ town, zmanim: z.times, week: (h.items ?? []).map((i: any) => ({ title: i.title, date: i.date, category: i.category, yomtov: i.yomtov })) });
        }
        if (src === "sports" || src === "nfl") {
          const lgA = String(a.league || "").toLowerCase(), old = picks.team || (row.owner ? "nyj" : "");
          const mine = Array.isArray(picks.teams) ? picks.teams : old ? [["nfl", old]] : [];
          const want = ((a.team ? [[lgA || "nfl", String(a.team).toLowerCase()]] : FOLLOW.includes(lgA) ? [[lgA, "all"]] : lgA ? mine.filter((t: any) => t?.[0] === lgA) : mine) as any[]).filter(okTeam).slice(0, 15);
          if (!want.length) return a.team ? "Use one of the league names and ESPN's short team name." : "They haven't picked a team there (Plugs > Sports). Ask which team.";
          const now = Date.now(), few = want.length > 3 ? 2 : 5;
          return JSON.stringify(await Promise.all(want.map(async ([lg, id, name]) => {
            if (id === "all") return { league: lg, ...await followed(lg) };
            const r = await season(lg, String(id)), evs = r.events, st = (e: any) => e.competitions[0].status?.type;
            const live = evs.find((e: any) => !st(e)?.completed && new Date(e.date).getTime() < now && new Date(e.date).getTime() > now - 5 * 3600e3);
            // the schedule has no score while a game is on; the league scoreboard does
            const on = live ? ((await board(lg))?.events ?? []).find((e: any) => e.id === live.id) ?? live : null;
            const line = (e: any) => ({ date: e.date, name: e.shortName, status: st(e)?.shortDetail, score: e.competitions[0].competitors.map((x: any) => `${x.team?.abbreviation} ${x.score?.displayValue ?? x.score ?? ""}`).join(" - ") });
            return { league: lg, team: r.team?.displayName ?? name ?? id, record: r.team?.recordSummary, live: on ? line(on) : undefined, last: evs.filter((e: any) => st(e)?.completed).slice(-few).map(line), next: evs.filter((e: any) => !st(e)?.completed && new Date(e.date).getTime() > now).slice(0, few - 1).map((e: any) => ({ date: e.date, name: e.shortName })) };
          })));
        }
        if (src === "stocks") {
          const syms = Array.isArray(a.symbols) && a.symbols.length ? a.symbols : (picks.stocks?.length ? picks.stocks : ["SPY", "QQQ", "DIA"]);
          const r = await fetch(`${url}/functions/v1/nota`, { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "x-nota-who": me, "Content-Type": "application/json" }, body: JSON.stringify({ action: "stocks", syms }) });
          return JSON.stringify(await r.json());
        }
        if (src === "sefaria") {
          const r = await (await fetch(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(String(a.ref || ""))}?version=english&version=primary`)).json();
          if (r.error) return "Sefaria: " + r.error;
          const strip = (x: any): string => (Array.isArray(x) ? x.map(strip).join(" ") : String(x ?? "")).replace(/<[^>]+>/g, "");
          return JSON.stringify({ ref: r.ref, versions: (r.versions ?? []).map((v: any) => ({ lang: v.language, title: v.versionTitle, text: strip(v.text).slice(0, 6000) })) });
        }
        if (src === "news") {
          const r = await fetch(`${url}/functions/v1/nota`, { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "x-nota-who": me, "Content-Type": "application/json" }, body: JSON.stringify({ action: "news" }) });
          return JSON.stringify(await r.json());
        }
        return "Unknown source.";
      } catch (e) { return "Lookup failed: " + (e as Error).message; }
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
      else if (b.name === "my_items_delete") { const it = (await user.from("nota_items").select("kind,title").eq("id", i.id).maybeSingle()).data; details = it ? `${it.kind}: ${it.title}` : `#${i.id}`; }
      else if (b.name === "google_change") {
        const a = i.args ?? {};
        details = i.action === "gmail_send" ? `To: ${a.to ?? "(the sender)"}${a.subject ? "\nSubject: " + a.subject : ""}\n\n${a.text ?? ""}`
          : i.action === "gmail_modify" ? `${(a.ids ?? []).length} email(s): ${[a.archive && "archive", a.read && "mark read", a.star && "star", a.label && "label " + a.label].filter(Boolean).join(", ")}`
          : i.action === "cal_add" ? `${a.title}\n${a.start}${a.end ? " to " + a.end : ""}${a.where ? "\n" + a.where : ""}`
          : `${a.name}\n${short(a.text ?? "")}`;
      }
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

    // Moe bought $5 of credits on 2026-12-21. When Nota's own count says about $1 is left, email him once.
    // (settings key nota_credit = {start_cents, since, warned}; when he buys more, change start_cents/since and warned=false)
    async function creditCheck() {
      const c = (await admin.from("settings").select("value").eq("key", "nota_credit").maybeSingle()).data?.value ?? { start_cents: 500, since: "2026-12-21", warned: false };
      if (c.warned) return;
      const used = ((await admin.from("nota_usage").select("cents").gte("day", c.since)).data ?? []).reduce((a: number, r: any) => a + Number(r.cents || 0), 0);
      const left = Number(c.start_cents) - used;
      if (left > 100) return;
      const key = Deno.env.get("RESEND_API_KEY"); if (!key) return;
      await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: "Nota <news@community-corner.org>", to: ["moshbeils@gmail.com"], subject: `Nota: about $${(Math.max(0, left) / 100).toFixed(2)} of credit left`,
          html: `<div style="font:16px/1.5 Arial,sans-serif;color:#0E1116"><h2 style="margin:0 0 8px">Nota is almost out of brain juice</h2><p>By Nota's own count, about <b>$${(Math.max(0, left) / 100).toFixed(2)}</b> is left of the $${(c.start_cents / 100).toFixed(2)} you added on ${c.since}. When it hits $0, Nota switches to its joke backup brain.</p><p>To add more: <a href="https://console.anthropic.com/settings/billing">Claude Console → Billing</a>. Then tell Claude Code so it resets the count.</p><p style="color:#5A6372;font-size:13px">NOTA v2 by MBWEBS</p></div>` }) });
      await admin.from("settings").upsert({ key: "nota_credit", value: { ...c, warned: true, warned_at: new Date().toISOString(), left_cents: Math.round(left) } });
    }
    const done = async (b: any) => {
      if (cents > 0) {
        const cur = (await admin.from("nota_usage").select("cents").eq("day", today).eq("who", me).maybeSingle()).data?.cents ?? 0;
        await admin.from("nota_usage").upsert({ day: today, who: me, cents: Number(cur) + cents });
        const C2 = await creditsGet(); const c2 = C2.people[me] ?? { granted: row.owner ? 100 : 400, used: 0 };
        c2.used = Math.round((Number(c2.used) + cents) * 100) / 100; C2.people[me] = c2;
        await admin.from("settings").upsert({ key: "nota_credits", value: C2 });
        myCr.used = c2.used; myCr.granted = c2.granted;
        await creditCheck().catch(() => {});
      }
      return json({ ...b, brain: brainName, capped, cents: Math.round(cents * 100) / 100, credits: { left: Math.max(0, Math.round(Number(myCr.granted) - Number(myCr.used))), granted: Number(myCr.granted) } });
    };
    const t0 = Date.now(), round = Math.max(0, Math.min(3, Number(body.round) || 0));   // long jobs come back in rounds (the page sends them again)
    const hurry = round >= 2 ? "\nThis job is running long. Stop looking things up: finish it now with what you have, or say in one line what's missing." : "";
    for (let step = 0; step < 12 && Date.now() - t0 < 80e3; step++) {
      const res: any = await client.beta.messages.create({
        model: brain.model,
        max_tokens: brain.max_tokens,
        ...(brainName === "max" ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),   // Haiku has no server-side fallback
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system: SYSTEM + "\n\n" + style + `\nToday is ${new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "long", year: "numeric", month: "long", day: "numeric" })}. You're talking to ${me}${row.owner ? " (Moe, the owner)" : ""}.` + offNote + memText + hurry,
        tools: [...tools.filter((t) => !(off.has("google") && /^google/.test(t.name))), ...(off.has("web") ? [] : SERVER_TOOLS)],
        messages,
      } as any);
      const u = res.usage ?? {}, p = brain.price;
      cents += Number(u.server_tool_use?.web_search_requests ?? 0) * 1;   // web search = 1 cent each
      cents += ((u.input_tokens ?? 0) * p.in + (u.output_tokens ?? 0) * p.out + (u.cache_read_input_tokens ?? 0) * p.read + (u.cache_creation_input_tokens ?? 0) * p.write) / 1e6 * 100;
      messages.push({ role: "assistant", content: res.content });
      const text = res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
      if (res.stop_reason === "refusal") return done({ messages, reply: text || "Sorry, I can't help with that one.", pending: [] });
      if (res.stop_reason === "pause_turn") continue;
      const calls = res.content.filter((b: any) => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || !calls.length) return done({ messages, reply: text, pending: [] });
      if (calls.some(needsMax)) codeTurn();
      // a change? stop and ask the admin first
      if (calls.some((c: any) => WRITES.has(c.name))) return done({ messages, reply: text, pending: await Promise.all(calls.filter((c: any) => WRITES.has(c.name)).map(card)) });
      const results = [];
      for (const c of calls) results.push({ type: "tool_result", tool_use_id: c.id, content: await run(c.name, c.input) });
      messages.push({ role: "user", content: results });
    }
    if (round < 3 && messages[messages.length - 1].role === "user") return done({ messages, reply: "", pending: [], more: true, round: round + 1 });
    return done({ messages, reply: "That one got too big for me and I didn't finish. Nothing was changed. Try one smaller piece at a time.", pending: [] });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "The ANTHROPIC_API_KEY secret didn't work. Check it in Supabase." }, 503);
    if (e instanceof Anthropic.RateLimitError) return json({ error: "Too many questions at once. Wait a minute." }, 429);
    if (e instanceof Anthropic.APIError) return json({ error: `Claude had a problem (${e.status}). Try again.` }, 502);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
