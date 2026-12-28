# Reads the words of every column in every published issue, for the /read/ pages that Google can read (made by share-pages.mjs).
# For each column it finds the saved column picture on the printed page, then takes the PDF's own words from that spot.
# Results are kept in column-words.json, so each column is only read once. A column it can't find for sure is saved as "" (no page).
# Run from the site folder: python3 tools/column-words.py   (needs poppler-utils, and pip install opencv-python-headless numpy)
# The share-pages GitHub robot runs this every hour and commits whatever changed. With --local it uses only the files in this folder.
import glob, json, os, re, subprocess, sys, tempfile, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np

DB = "https://yamagpbcprjeltjbukad.supabase.co"
KEY = "sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3"   # the public key the site itself uses
OUT, LOCAL = "column-words.json", "--local" in sys.argv
cv2.setNumThreads(1)

def get(url, headers={}):
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
        return r.read()
slugify = lambda t: re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", re.sub(r"['’]", "", str(t).lower())))
fold = lambda t: re.sub(r"[^a-z0-9]+", "", t.lower())

# ---------- which columns there are: [num, slug, name, picture] ----------
d = json.load(open("columns.json"))
want = [(e[0], d["slugs"][e[1]], d["columns"][e[1]], f"columns/{e[0]}/{d['slugs'][e[1]]}.jpg") for e in d["entries"]]
if LOCAL:
    published = {n for n, *_ in want if os.path.exists(f"issues/{n}/issue.pdf")}
else:
    rows = json.loads(get(f"{DB}/rest/v1/issues?select=num,columns&published=eq.true", {"apikey": KEY}))
    if not rows: sys.exit("No issues came back: not touching anything")
    published = {r["num"] for r in rows}
    seen = {(n, s) for n, s, *_ in want}
    for r in rows:
        for c in r["columns"] or []:
            if not c or not c.get("name") or not c.get("img"): continue
            slug = re.sub(r"^whats-up-all-about$", "whats-up", slugify(c["name"]))   # the one renamed column whose web name changes too (COLFIX in share-pages.mjs)
            if (r["num"], slug) not in seen:
                seen.add((r["num"], slug)); want.append((r["num"], slug, c["name"], c["img"]))
want = [w for w in want if w[0] in published]
old = json.load(open(OUT)) if os.path.exists(OUT) else {}
todo = {}
for w in want:
    if f"{w[0]}/{w[1]}" not in old: todo.setdefault(w[0], []).append(w)

# ---------- finding a column on its page ----------
def best_spot(im, pages):
    best = (-1, 0, 0, 0, 0, 0)
    def look(page, k, widths, scale, best):
        p = cv2.resize(page, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale != 1 else page
        for w in widths:
            tw, th = round(w * scale), round(w * scale * im.shape[0] / im.shape[1])
            if tw < 8 or th < 8 or th > p.shape[0] or tw > p.shape[1]: continue
            r = cv2.matchTemplate(p, cv2.resize(im, (tw, th), interpolation=cv2.INTER_AREA), cv2.TM_CCOEFF_NORMED)
            _, v, _, at = cv2.minMaxLoc(r)
            if v > best[0]: best = (v, k, at[0] / scale, at[1] / scale, w, w * im.shape[0] / im.shape[1])
        return best
    for k, page in enumerate(pages):
        W = page.shape[1]
        wide = W > page.shape[0] * 1.15
        best = look(page, k, range(int(W * .1), int(W * (.52 if wide else 1)), 8), .4, best)
    if best[0] > 0: best = look(pages[best[1]], best[1], range(int(best[4]) - 10, int(best[4]) + 11, 2), 1, (best[0] - .15,) + best[1:])
    return best

# ---------- tidying the words ----------
def tidy(raw, name):
    t = unicodedata.normalize("NFKC", raw).replace("\f", "\n")
    t = re.sub(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad]", "", t)
    lines = [re.sub(r"[ \t]+", " ", l).strip() for l in t.split("\n")]
    # the top bar (column name, "By: ...") is already the page's heading
    top = [i for i, l in enumerate(lines[:14]) if re.search(r"\bBy ?:", l) or (fold(name) and fold(l).startswith(fold(name)))]
    if top: lines = lines[max(top) + 1:]
    lines = [l for l in lines if "is an imprint of" not in l and not re.fullmatch(r"\W*All Rights Reserved\W*", l, re.I)]
    lines = [re.sub(r"\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b|\S+@\S+\.\w+", "", l).strip() for l in lines]   # no phone numbers or emails
    blocks, cur = [], []
    for l in lines + [""]:
        if l: cur.append(l)
        elif cur: blocks.append(cur); cur = []
    out = []
    for b in blocks:
        full, para = max(map(len, b)), b[0]
        for prev, l in zip(b, b[1:]):
            # a line that nearly fills the column runs on into the next one; a short one was meant to end there
            if len(prev) > full * .72 and not re.match(r"(\d+[.)]|[•*-]|Q[.:]|A[.:]|[½¼¾⅓⅔])\s?", l) and not (len(prev) < full * .9 and re.search(r"[.!?:]$", prev)): para += " " + l
            else: out.append(para); para = l
        out.append(para)
    return "\n".join(p for p in out if re.search(r"\w", p) and not re.fullmatch(r"\W*(Phone|Tel|Email|Call|\d+)\W*", p, re.I))

def read_issue(n):
    res = {}
    with tempfile.TemporaryDirectory() as tmp:
        pdf = f"issues/{n}/issue.pdf"
        if not os.path.exists(pdf):
            pdf = f"{tmp}/issue.pdf"
            open(pdf, "wb").write(get(f"{DB}/storage/v1/object/public/issues/{n}/issue.pdf"))
        subprocess.run(["pdftoppm", "-r", "72", "-gray", pdf, f"{tmp}/p"], check=True, stderr=subprocess.DEVNULL)
        pages = [cv2.imread(p, 0) for p in sorted(glob.glob(f"{tmp}/p-*.pgm"))]
        for _, slug, name, src in todo[n]:
            data = open(src, "rb").read() if os.path.exists(src) else get(src)
            im = cv2.imdecode(np.frombuffer(data, np.uint8), 0)
            v, k, x, y, w, h = best_spot(im, pages)
            raw = subprocess.run(["pdftotext", "-r", "72", "-f", str(k + 1), "-l", str(k + 1), "-x", str(round(x)), "-y", str(round(y)),
                                  "-W", str(round(w)), "-H", str(round(h)), "-enc", "UTF-8", pdf, "-"], capture_output=True).stdout.decode("utf-8", "ignore")
            named = fold(name)[:9] in fold(raw[:400])
            sure = v >= .8 or (v >= .5 and named)
            res[f"{n}/{slug}"] = tidy(raw, name) if sure else ""
            if not sure or not named: print(f"  #{n} {slug}: match {v:.2f}{'' if named else ', name not seen'}{'' if sure else ' -> skipped'}")
    return n, res

def safe(n):
    try: return read_issue(n)
    except Exception as e: print(f"#{n}: {type(e).__name__} {e} (tries again next time)"); return n, {}
if todo:
    with ThreadPoolExecutor(os.cpu_count() or 2) as ex:
        for n, res in ex.map(safe, sorted(todo, reverse=True)): old.update(res)
keep = {f"{n}/{s}" for n, s, *_ in want}
new = {k: old[k] for k in sorted(old, key=lambda k: (-int(k.split("/")[0]), k)) if LOCAL or k in keep}
if todo or new != old: json.dump(new, open(OUT, "w"), ensure_ascii=False, indent=0)
print(f"{len(new)} columns, {sum(map(bool, new.values()))} with words, {sum(len(v) for v in todo.values())} looked at now")
