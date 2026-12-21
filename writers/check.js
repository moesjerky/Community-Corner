// Writer Nota: free live spelling + grammar squiggles (Harper, runs in the browser, $0, private)
const V = '3.2.0', CDN = `https://cdn.jsdelivr.net/npm/harper.js@${V}/dist/`;
const ta = document.getElementById('body'); if (!ta) throw 0;
const paper = ta.parentElement;
// Words the paper uses all the time that a normal dictionary doesn't know
const OURS = `Hashem Hashem's Shabbos Shabbat Yom Tov Yomim Tovim Torah Torahs Gemara Gemoras Mishna Mishnah Halacha Halachos halacha halachic
yeshiva yeshivas yeshivos bochur bochurim bachur bochurs kollel shul shuls davening daven davened davens minyan minyanim Rebbe Rebbes rebbe rav rabbonim
Rabbeinu Rashi Rambam Chazal chazal tzaddik tzaddikim chesed tzedakah tzedaka mitzvah mitzvos mitzvot simcha simchas chasuna chasunah bris kiddush Kiddush
havdalah Havdalah challah challos cholent kugel kugels shtender sefer sefarim seforim siddur siddurim tefillah tefillos tefillin tallis talis tzitzis kippah yarmulke
sheitel tichel frum frummer heimish heimishe Yiddishkeit Yiddish chassidish chassidim Chassidim Litvish yeshivish Monsey Lakewood Brooklyn Boro Williamsburg
Pesach Sukkos Sukkot Shavuos Purim Chanukah Chanuka Rosh Hashanah Hashana Kippur Tisha Bav Elul Nissan Adar Kislev Tishrei Teves Shevat Iyar Sivan Tammuz Av Cheshvan
parsha parshah parshas Bereishis Shemos Vayikra Bamidbar Devarim dvar d'var Divrei bracha brachos beracha shalom Shalom aleichem gut Gut Shabbos Kol Tuv kol tuv
baruch Baruch Boruch IY"H iy"h B"H b"h Bli neder bli neder zt"l a"h shlita shlit"a ztz"l chas veshalom chv"sh nebach nebech mazel tov Mazel shidduch shidduchim
kallah chosson chassan bubby zeidy zaidy Bubby Zeidy Abba Ima Totty Mommy ruchniyus gashmiyus emunah bitachon middos hakaras hatov teshuvah kavanah kavana
shiur shiurim chavrusa chavrusos mashgiach menahel Rosh Yeshiva limud seder sedarim bein hazmanim zman erev Erev motzei Motzei Shabbos mevorchim`.split(/\s+/);

const css = document.createElement('style');
css.textContent = `
.paper .ck-hl{position:absolute;left:0;right:0;z-index:0;pointer-events:none;color:transparent;white-space:pre-wrap;overflow-wrap:break-word;word-wrap:break-word;
 padding:16px 22px 20px;font:17px/1.5 Arial,Helvetica,sans-serif;box-sizing:border-box}
.paper textarea#body{position:relative;z-index:1}
.ck-hl mark{background:none;color:transparent;text-decoration:underline wavy #D7263D;text-decoration-thickness:2px;text-underline-offset:4px;text-decoration-skip-ink:none}
.ck-hl mark.g{text-decoration-color:#1f6fd6}
.ck-pop{position:absolute;z-index:5;background:#0B1F3A;color:#fff;border:3px solid #0B1F3A;box-shadow:6px 6px 0 #F6E58D;padding:12px 14px;max-width:320px;font:15px/1.4 "Helvetica Neue",Helvetica,Arial,sans-serif;animation:ckin .14s ease-out}
@keyframes ckin{from{transform:translateY(6px);opacity:0}}
.ck-pop small{display:block;font:700 11px Helvetica,Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#F6E58D;margin-bottom:4px}
.ck-pop .fx{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ck-pop button{font:700 15px Helvetica,Arial,sans-serif;border:0;padding:8px 12px;cursor:pointer;background:#F6E58D;color:#0B1F3A;transition:transform .1s}
.ck-pop button:hover{transform:translate(-2px,-2px);box-shadow:3px 3px 0 #fff}
.ck-pop button.q{background:transparent;color:#fff;text-decoration:underline;padding:8px 4px}
.ck-st{display:block;margin-top:4px;font:700 13px Helvetica,Arial,sans-serif;color:#555;cursor:pointer;background:none;border:0;padding:0;text-align:left}
.ck-st b{color:#D7263D}`;
document.head.appendChild(css);

const hl = document.createElement('div'); hl.className = 'ck-hl'; hl.setAttribute('aria-hidden', 'true');
paper.insertBefore(hl, ta);
const st = document.createElement('button'); st.type = 'button'; st.className = 'ck-st'; st.textContent = 'Spell check loading…';
paper.after(st);
let pop = null, lints = [], linter = null, last = null, busy = false, again = false;
const OFF = localStorage.getItem('ck-off') === '1';
const MY = JSON.parse(localStorage.getItem('ck-words') || '[]');
const IGN = new Set(JSON.parse(localStorage.getItem('ck-ign') || '[]'));
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function place() { hl.style.top = ta.offsetTop + 'px'; hl.style.height = ta.offsetHeight + 'px'; }
function paint() {
  place();
  const t = ta.value; let h = '', i = 0;
  for (const L of lints) { if (L.s < i) continue; h += esc(t.slice(i, L.s)) + `<mark class="${L.sp ? '' : 'g'}" data-i="${L.id}">${esc(t.slice(L.s, L.e))}</mark>`; i = L.e; }
  hl.innerHTML = h + esc(t.slice(i)) + '\n';
  const n = lints.length;
  st.innerHTML = n ? `<b>${n}</b> thing${n > 1 ? 's' : ''} to check: tap the squiggles` : (t.trim() ? 'Spelling + grammar: all good' : 'Spell check on');
}
function key(L, t) { return L.kind + '|' + t.slice(L.s, L.e).toLowerCase(); }

async function run() {
  if (!linter || OFF) return;
  if (busy) { again = true; return; }
  const t = ta.value; if (t === last) return; last = t; busy = true;
  try {
    const raw = await linter.lint(t, { language: 'plaintext' });
    // Harper counts characters; JS strings count UTF-16 units: map them
    const map = []; let u = 0; for (const ch of t) { map.push(u); u += ch.length; } map.push(u);
    if (ta.value !== t) { busy = false; last = null; return run(); }
    lints = raw.map((l, id) => {
      const sp = l.span(), kind = l.lint_kind();
      return { id, s: map[sp.start] ?? sp.start, e: map[sp.end] ?? sp.end, kind, sp: kind === 'Spelling', msg: l.message().replace(/`([^`]*)`/g, '“$1”'),
        fix: l.suggestions().slice(0, 4).map(s => ({ k: s.kind(), r: s.get_replacement_text() })) };
    }).filter(L => !IGN.has(key(L, t))).sort((a, b) => a.s - b.s);
    paint(); hide(); show();
  } catch (e) { console.warn('check', e); st.textContent = 'Spell check off'; }
  busy = false; if (again) { again = false; run(); }
}

function hide() { if (pop) { pop.remove(); pop = null; } }
function show() {
  if (document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) return;
  const p = ta.selectionStart, L = lints.find(x => p >= x.s && p <= x.e); if (!L) return hide();
  const m = hl.querySelector(`mark[data-i="${L.id}"]`); if (!m) return;
  hide();
  const r = m.getBoundingClientRect(), pr = paper.getBoundingClientRect();
  pop = document.createElement('div'); pop.className = 'ck-pop';
  const word = ta.value.slice(L.s, L.e);
  pop.innerHTML = `<small>${L.sp ? 'Spelling' : 'Grammar'}</small>${esc(L.msg)}<div class="fx">${L.fix.map((f, i) =>
    `<button data-f="${i}">${f.k === 1 ? 'Remove it' : esc(f.r || '(blank)')}</button>`).join('')}${L.sp ? `<button class="q" data-a>Add “${esc(word)}”</button>` : ''}<button class="q" data-x>Ignore</button></div>`;
  pop.style.left = Math.max(6, Math.min(r.left - pr.left, pr.width - 330)) + 'px';
  pop.style.top = (r.bottom - pr.top + 8) + 'px';
  paper.appendChild(pop);
  pop.onmousedown = e => e.preventDefault(); // keep the cursor in the column
  pop.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f != null) {
      const f = L.fix[+b.dataset.f];
      ta.setRangeText(f.k === 1 ? '' : f.r, L.s, L.e, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (b.dataset.a != null) {
      MY.push(word); localStorage.setItem('ck-words', JSON.stringify(MY)); await linter.importWords([word]); last = null;
    } else {
      IGN.add(key(L, ta.value)); localStorage.setItem('ck-ign', JSON.stringify([...IGN].slice(-300))); lints = lints.filter(x => x !== L); paint();
    }
    hide(); ta.focus(); run();
  };
}

let tm;
ta.addEventListener('input', () => { hide(); lints = lints.filter(L => L.e <= ta.selectionStart - 1 || L.s > ta.selectionStart); paint(); clearTimeout(tm); tm = setTimeout(run, 700); });
ta.addEventListener('click', show); ta.addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) show(); });
ta.addEventListener('blur', () => setTimeout(hide, 150));
window.addEventListener('resize', () => { place(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
// The page also fills the column in by itself (drafts, switching columns): catch that too
setInterval(() => { if (ta.value !== last && !busy) { paint(); clearTimeout(tm); tm = setTimeout(run, 300); } else place(); }, 1500);
st.onclick = () => { localStorage.setItem('ck-off', OFF ? '0' : '1'); location.reload(); };

if (OFF) { st.textContent = 'Spell check off: tap to turn on'; }
else {
  const go = async () => {
    try {
      const H = await import(CDN + 'index.js'), B = await import(CDN + 'binary.js');
      const l = new H.LocalLinter({ binary: B.binary, dialect: H.Dialect.American });
      await l.setup(); await l.importWords(OURS.concat(MY));
      linter = l; ta.spellcheck = false; last = null; paint(); run();
    } catch (e) { console.warn('check load', e); st.textContent = 'Spell check could not load'; }
  };
  ('requestIdleCallback' in window ? requestIdleCallback : setTimeout)(go, { timeout: 2500 });
}
