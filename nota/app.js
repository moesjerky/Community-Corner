/* NOTA v2 by MBWEBS: the page shell. Login, side tabs, shared helpers (items, editor, stamp), and the Desk widgets.
   Desk + Talk = the Nota chat in talk.js. The other tabs live in tabs.js, days.js, mail.js; Cmd+K in search.js. */
(()=>{
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const sb=window.CC_SB;
const ADMIN={issues:'list',inbox:'inbox',writers:'writers',sponsors:'spons',fun:'funs',subscribers:'subs',settings:'settings'};   // admin sections inside Nota
const TABS=['desk','talk','days','mail','jot','do','plugs','people','money','later','stats','requests','activity',...Object.keys(ADMIN)];
const PANES=['days','mail','jot','do','plugs','people','money','later','stats','requests','activity'];
const A=window.NA={$,esc,sb,me:{email:'',owner:false,name:''},prefs:{},render:{},tab:'desk'};

/* ---------- small helpers everyone uses ---------- */
A.ny=d=>new Date(d).toLocaleString('en-US',{timeZone:'America/New_York'});
A.day=d=>{const x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
A.time=d=>new Date(d).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).replace(':00','').replace(' ','').toLowerCase();
A.when=d=>{if(!d)return '';const x=new Date(d),t=new Date(),k=A.day(x),td=A.day(t),tm=A.day(new Date(t.getTime()+864e5));
  const dd=k===td?'Today':k===tm?'Tomorrow':x.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  return (x.getHours()||x.getMinutes())?dd+' '+A.time(x):dd};
A.money=n=>(n<0?'-':'')+'$'+Math.abs(+n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
A.toast=t=>{const d=document.createElement('div');d.className='ai-note';d.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99;background:#C6F432;color:#0E1116;font-weight:700;padding:10px 16px;border:0';d.textContent=t;document.body.append(d);setTimeout(()=>d.remove(),2600)};
A.stamp=(el,txt='DONE')=>{const s=document.createElement('span');s.className='stampfx';s.textContent=txt;el.style.position=el.style.position||'relative';el.append(s);try{window.NOTA&&NOTA.sound.stamp()}catch(e){}setTimeout(()=>s.remove(),1700)};
A.click=()=>{try{window.NOTA&&NOTA.sound.click()}catch(e){}};

/* items: one table (nota_items) for notes, tasks, contacts, links, money, events */
A.items=async(kind,opts={})=>{let q=sb.from('nota_items').select('*').eq('kind',kind);if(opts.done!==undefined)q=q.eq('done',opts.done);
  q=q.order(opts.order||'updated_at',{ascending:!!opts.asc}).limit(opts.limit||500);const {data,error}=await q;if(error)throw error;return data||[]};
A.add=async row=>{const {data,error}=await sb.from('nota_items').insert(row).select().single();if(error){A.toast('Could not save: '+error.message);throw error}if(row.kind==='task')A.did('todo');return data};
A.upd=async(id,patch)=>{const {data,error}=await sb.from('nota_items').update(patch).eq('id',id).select().single();if(error){A.toast('Could not save: '+error.message);throw error}return data};
A.del=async id=>{const {error}=await sb.from('nota_items').delete().eq('id',id);if(error){A.toast('Could not delete: '+error.message);throw error}};
A.savePrefs=async()=>{await sb.from('nota_prefs').upsert({who:A.me.email,data:A.prefs})};

/* editor sheet: fields = [{k,label,type,options}] ; returns a promise with the values (or null) */
A.editor=({title,fields,values={},del,big})=>new Promise(res=>{
  const s=document.createElement('div');s.className='ed';
  const f=fields.map(x=>{const v=values[x.k]??'';
    if(x.type==='title')return `<input class="ttl" data-k="${x.k}" placeholder="${esc(x.label)}" value="${esc(v)}">`;
    if(x.type==='big')return `<textarea class="big-t" data-k="${x.k}" placeholder="${esc(x.label)}">${esc(v)}</textarea>`;
    if(x.type==='check')return `<label class="tg"><input type="checkbox" data-k="${x.k}" ${v?'checked':''}>${esc(x.label)}</label>`;
    if(x.type==='select')return `<label>${esc(x.label)}<select data-k="${x.k}">${x.options.map(o=>`<option value="${esc(o[0])}" ${String(o[0])===String(v)?'selected':''}>${esc(o[1])}</option>`).join('')}</select></label>`;
    if(x.type==='area')return `<label>${esc(x.label)}<textarea data-k="${x.k}" rows="4">${esc(v)}</textarea></label>`;
    return `<label>${esc(x.label)}<input type="${x.type||'text'}" data-k="${x.k}" value="${esc(v)}" ${x.step?`step="${x.step}"`:''}></label>`});
  // pair up small fields two per row
  let body='',buf=[];const small=x=>!['title','big','area','check'].includes(x.type);
  fields.forEach((x,i)=>{if(small(x)){buf.push(f[i]);if(buf.length===2){body+=`<div class="two">${buf.join('')}</div>`;buf=[]}}else{if(buf.length){body+=`<div class="two">${buf.join('')}</div>`;buf=[]}body+=f[i]}});
  if(buf.length)body+=`<div class="two">${buf.join('')}</div>`;
  s.innerHTML=`<div class="ed-in"><div class="ed-top"><b style="font:400 22px var(--display)">${esc(title)}</b><span class="sp"></span>${del?'<button type="button" class="btn alt sm" data-a="del">Delete</button>':''}<button type="button" class="btn alt sm" data-a="x">Cancel</button><button type="button" class="btn sm" data-a="ok">Save</button></div><div class="ed-body">${body}</div></div>`;
  document.body.append(s);
  const done=v=>{s.remove();removeEventListener('keydown',kd);res(v)};
  const get=()=>{const o={};s.querySelectorAll('[data-k]').forEach(el=>o[el.dataset.k]=el.type==='checkbox'?el.checked:el.value);return o};
  const kd=e=>{if(e.key==='Escape')done(null);if(e.key==='Enter'&&(e.metaKey||e.ctrlKey))done(get())};addEventListener('keydown',kd);
  s.onclick=e=>{if(e.target===s)done(null);const a=e.target.closest('[data-a]');if(!a)return;if(a.dataset.a==='x')done(null);if(a.dataset.a==='ok')done(get());
    if(a.dataset.a==='del'){if(a.dataset.arm){done({__delete:true})}else{a.dataset.arm=1;a.textContent='Sure? Delete';a.classList.add('red')}}};
  setTimeout(()=>{const el=s.querySelector('[data-k]');el&&el.focus()},30);
});
/* yes/no sheet (instead of the browser's pop-up) */
A.confirm=(msg,yes='Yes',no='Cancel')=>new Promise(res=>{const s=document.createElement('div');s.className='ed';
  s.innerHTML=`<div class="ed-in" style="width:min(460px,100%)"><div class="ed-body"><div style="font:400 24px/1.15 var(--display)">${esc(msg)}</div><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px"><button type="button" class="btn alt" data-a="n">${esc(no)}</button><button type="button" class="btn" data-a="y">${esc(yes)}</button></div></div></div>`;
  document.body.append(s);const done=v=>{s.remove();removeEventListener('keydown',kd);res(v)};const kd=e=>{if(e.key==='Escape')done(false);if(e.key==='Enter')done(true)};addEventListener('keydown',kd);
  s.onclick=e=>{if(e.target===s)done(false);const a=e.target.closest('[data-a]');if(a)done(a.dataset.a==='y')};setTimeout(()=>s.querySelector('[data-a="y"]').focus(),30)});
A.dt=v=>{if(!v)return '';const d=new Date(v);if(isNaN(d))return '';const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`};

/* ---------- tabs ---------- */
window.showView=v=>{if(v==='bot')go(A.tab==='talk'?'talk':'desk',true)};   // talk.js asks for 'bot'
function paint(t){document.querySelectorAll('#tabs [data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===t))}
function go(t,quiet){
  if(!TABS.includes(t))t='desk';A.tab=t;paint(t);
  const chatSide=t==='desk'||t==='talk';
  $('v-bot').hidden=!chatSide;PANES.forEach(p=>$('p-'+p).hidden=p!==t);
  $('p-admin').hidden=!ADMIN[t];if(ADMIN[t])adminGo(ADMIN[t]);
  if(!quiet){if(t==='desk')NOTA.home();if(t==='talk')NOTA.chat()}
  if(!chatSide&&A.render[t])A.render[t]($('p-'+t));
  if(t==='stats'||t==='requests')A.did(t);
  if(location.hash!=='#'+t)history.replaceState(null,'','#'+t);
  scrollTo(0,0);
}
A.go=go;
addEventListener('nota-mode',e=>{if(!$('v-bot').hidden){A.tab=e.detail==='home'?'desk':'talk';paint(A.tab);history.replaceState(null,'','#'+A.tab);if(A.tab==='desk')drawDesk()}});
$('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(!b)return;A.click();go(b.dataset.t)});
addEventListener('hashchange',()=>{const t=location.hash.slice(1);if(t&&t!==A.tab)go(t)});
// number keys 1-7 jump tabs when not typing
addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey||$('app').hidden)return;const tg=e.target.tagName;if(tg==='INPUT'||tg==='TEXTAREA'||tg==='SELECT'||e.target.isContentEditable)return;
  const n=+e.key;if(n>=1&&n<=7){go(TABS[n-1])}});

/* ---------- the admin, inside Nota: one frame, Nota's sidebar picks the section ---------- */
let adminReady=false,wantIssue=0;
A.openIssue=n=>{wantIssue=n;go('issues')};   // Issues tab, straight into one issue
function adminGo(sec){
  const box=$('p-admin');let f=box.querySelector('iframe');
  if(!f){f=document.createElement('iframe');f.title='Community Corner admin';f.src='../admin/?embed=1&t='+Math.floor(Date.now()/6e5)+'#'+sec;box.append(f);f.onload=()=>{adminReady=true;if(wantIssue)setTimeout(()=>adminGo('list'),700)};return}
  if(adminReady){f.contentWindow.postMessage({go:sec,issue:sec==='list'?wantIssue:0},location.origin);wantIssue=0}else f.src='../admin/?embed=1&t='+Math.floor(Date.now()/6e5)+'#'+sec;
}
A.adminGo=adminGo;
/* ---------- login ---------- */
async function boot(){
  const {data:{session}}=await sb.auth.getSession();
  if(!session){showLogin();return}
  const {data:ok}=await sb.rpc('is_admin');
  if(!ok){showLogin("This account isn't a Community Corner admin. Log in with an admin account.");return}
  A.me.email=session.user.email.toLowerCase();
  const r=(await sb.from('admins').select('owner').ilike('email',A.me.email).maybeSingle()).data||{};A.me.owner=!!r.owner;
  if(!A.me.owner){   // LOCKED for everyone but the owner until the owner flips "Open to Doni" in Plugs (settings key nota_open; only the owner can write it)
    const open=((await sb.from('settings').select('value').eq('key','nota_open').maybeSingle()).data||{}).value;
    if(!(open&&open.on===true)){showLogin('Nota is still being built. Moe will open it up soon.');$('ppad').hidden=$('pdots').hidden=true;$('pf').querySelector('p').hidden=true;return}}   // (don't sign them out of the admin)
  // owner only: ?as=doni shows Nota the way Doni sees it (still the owner's own login and data)
  if(A.me.owner&&new URLSearchParams(location.search).get('as')==='doni'){A.preview=true;A.me.owner=false;$('as-banner').hidden=false}
  A.prefs=((await sb.from('nota_prefs').select('data').eq('who',A.me.email).maybeSingle()).data||{}).data||{};
  A.me.team=A.prefs.team||(A.me.owner?'nyj':'');   // nobody else gets a team picked for them (Plugs > NFL)
  $('who').textContent=A.preview?'Doni (preview)':A.me.email;
  $('login').hidden=true;if(INTRO.need())await INTRO.run();   // new admins have to finish the intro first
  $('app').hidden=false;
  const t=location.hash.slice(1);   // read the tab BEFORE the chat brain starts (it resets the address to #desk)
  window.openBot();   // start the chat brain (loads ME, brief, recent chats)
  const p=new URLSearchParams(location.search);go(TABS.includes(t)?t:'desk',t==='desk'||!t);
  if(p.get('ask')){history.replaceState(null,'',location.pathname+(A.preview?'?as=doni':'')+'#talk');setTimeout(()=>{go('talk',true);NOTA.newChat();NOTA.ask(p.get('ask'))},400)}
  dispatchEvent(new Event('nota-ready'));
}
/* "Continue with Google": shows up by itself once Google login is turned on in Supabase (Auth > Providers > Google) */
(async()=>{try{const r=await fetch(window.CC_URL+'/auth/v1/settings',{headers:{apikey:window.CC_KEY}}).then(r=>r.json());
  if(r.external&&r.external.google){$('lg').hidden=false;$('lor').hidden=false}}catch(e){}})();
$('lg').onclick=async()=>{$('lm').textContent='';const {error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname,queryParams:{prompt:'select_account'}}});if(error)$('lm').textContent=error.message};
function showLogin(msg){$('app').hidden=true;$('login').hidden=false;$('lm').textContent=$('pm').textContent=msg||'';$('lmark').innerHTML=$('pmark').innerHTML=NOTA.mark;
  setTimeout(()=>{if(!$('pf').hidden)$('pf').focus()},50)}
/* PIN pad: 4 digits sends it. Mouse, touch or the number keys. Email + password stays as a backup. */
let PIN='';
function paintDots(){[...$('pdots').children].forEach((d,i)=>d.classList.toggle('on',i<PIN.length))}
async function pinGo(){
  const pf=$('pf');pf.classList.add('busy');$('pm').style.color='var(--mut)';$('pm').textContent='Checking…';
  try{
    const r=await fetch(window.CC_URL+'/functions/v1/nota',{method:'POST',headers:{'Content-Type':'application/json',apikey:window.CC_KEY,Authorization:'Bearer '+window.CC_KEY},body:JSON.stringify({action:'pin_login',pin:PIN})}).then(r=>r.json());
    if(r.error)throw new Error(r.error);
    const {error}=await sb.auth.verifyOtp({token_hash:r.token_hash,type:'magiclink'});
    if(error)throw new Error('Login broke: '+error.message);
    $('pdots').classList.add('ok');$('pm').textContent='';A.click&&A.click();
    setTimeout(()=>{$('pdots').classList.remove('ok');PIN='';paintDots();pf.classList.remove('busy');boot()},250);
  }catch(e){
    $('pm').style.color='';$('pm').textContent=e.message;PIN='';paintDots();pf.classList.remove('busy');
    pf.classList.remove('shake');void pf.offsetWidth;pf.classList.add('shake');navigator.vibrate&&navigator.vibrate(120);
  }
}
function pinKey(k){
  if($('pf').classList.contains('busy'))return;
  if(k==='mail'){$('pf').hidden=true;$('lf').hidden=false;$('le').focus();return}
  if(k==='del'){PIN=PIN.slice(0,-1);paintDots();return}
  if(PIN.length>=4)return;
  PIN+=k;paintDots();$('pm').textContent='';
  if(PIN.length===4)pinGo();
}
$('ppad').onclick=e=>{const b=e.target.closest('[data-k]');if(b)pinKey(b.dataset.k)};
addEventListener('keydown',e=>{if($('login').hidden||$('pf').hidden||$('ppad').hidden)return;
  if(/^\d$/.test(e.key)){pinKey(e.key);const b=$('ppad').querySelector(`[data-k="${e.key}"]`);b.classList.add('hit');setTimeout(()=>b.classList.remove('hit'),110)}
  else if(e.key==='Backspace')pinKey('del')});
$('lforgot').onclick=async()=>{const email=$('le').value.trim();if(!email){$('lm').textContent='Type your email first, then click Forgot password.';$('le').focus();return}
  $('lm').textContent='Sending…';const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:new URL('../admin/',location.href).href});   // the reset form lives on the old admin page
  $('lm').textContent=error?'Could not send the email. Try again in a minute.':'Check your email for a link to set a new password.'};
$('lpin').onclick=()=>{$('lf').hidden=true;$('pf').hidden=false;$('pm').textContent=''};
$('lf').onsubmit=async e=>{e.preventDefault();$('lm').textContent='Logging in…';
  const {error}=await sb.auth.signInWithPassword({email:$('le').value.trim(),password:$('lp').value});
  if(error){$('lm').textContent='Wrong email or password.';return}$('lm').textContent='';boot()};
$('out').onclick=async()=>{await sb.auth.signOut({scope:'local'});location.reload()};   // this browser only

/* ---------- credits: gas gauge + Upgrade ($5/$10/$20 top-ups; clicking emails Moe, he invoices by Square) ---------- */
A.credits=null;
A.setCredits=c=>{if(!c)return;A.credits=c;const g=$('gauge');if(!g)return;g.hidden=false;
  const pct=c.granted?Math.max(0,Math.min(1,c.left/c.granted)):0;$('g-n').textContent=Number(c.left).toLocaleString();$('g-bar').style.width=(pct*100)+'%';
  g.classList.toggle('low',pct<=.25);g.querySelector('.gu').textContent=c.left<=0?'Out. Upgrade \u2192':pct<=.25?'Running low. Upgrade \u2192':'Upgrade';
  dispatchEvent(new CustomEvent('nota-credits',{detail:c}))};
A.loadCredits=async()=>{try{A.setCredits(await A.backend('credits'))}catch(e){}};
A.upgrade=async(why)=>{
  const c=A.credits||{left:0,granted:0};const low=c.granted&&c.left/c.granted<=.25;
  const sh=document.createElement('div');sh.className='ed';
  sh.innerHTML=`<div class="ed-in" style="width:min(980px,100%)"><div class="ed-top"><span class="sp"></span><button type="button" class="btn alt sm" data-a="x">Close</button></div><div class="ed-body">
    <h2 class="up-h">Upgrade</h2><p class="up-sub">${why?esc(why)+' ':''}Top up whenever. No monthly charge. 100 credits for every $1.</p>
    <div class="up-now${low?' low':''}"><b>${Number(c.left).toLocaleString()}</b><span>credits left${c.granted?` of ${Number(c.granted).toLocaleString()}`:''}. A normal question is about 1-2 credits. A code change is about 10-20.</span></div>
    <div class="packs">${[5,10,20].map(u=>`<button type="button" class="pack${u===10?' best':''}" data-usd="${u}"><div class="usd">$${u}</div><div class="cr">${(u*100).toLocaleString()} credits</div><div class="nt">${u===5?'About 300 questions':u===10?'About 600 questions':'About 1,200 questions'}</div></button>`).join('')}</div>
    <p class="up-sub" id="up-msg" style="margin:20px 0 0">Pick one and Moe gets a note. He sends you a Square invoice, and your credits show up when it's paid.</p></div></div>`;
  document.body.append(sh);const close=()=>sh.parentNode&&sh.parentNode.removeChild(sh);
  sh.onclick=async e=>{if(e.target===sh||e.target.closest('[data-a="x"]'))return close();const b=e.target.closest('[data-usd]');if(!b)return;
    sh.querySelectorAll('.pack').forEach(x=>x.disabled=true);$('up-msg').textContent='Sending\u2026';
    try{await A.backend('upgrade',{usd:+b.dataset.usd});$('up-msg').innerHTML=`<b style="color:var(--lime)">Sent.</b> Moe got your $${b.dataset.usd} request. He'll send you a Square invoice.`;A.click&&A.click()}
    catch(err){$('up-msg').textContent=err.message;sh.querySelectorAll('.pack').forEach(x=>x.disabled=false)}}};
$('gauge').onclick=()=>A.upgrade();
addEventListener('nota-ready',()=>A.loadCredits());

/* ---------- Desk: quick buttons + widgets under the big greeting ---------- */
const QB=[['Do my emails','Do my emails: go through my inbox, sort what matters, and draft replies for the ones that need one.'],
  ["What's on today?","What's on my calendar and to-do list today and tomorrow? Keep it short."],
  ['Remind me…',null],['New note',null],['Get to know me',null],['Check the issue',"Check that this week's issue is ready: columns, ads, date and Fun Stuff."]];
async function drawQB(){const mail=await A.hasMail();
  const met=A.prefs.knew||firstOn();   // done already, or it's on the first-day list
  $('qb').innerHTML=QB.map((q,i)=>(i===0&&!mail)||(met&&q[0]==='Get to know me')?'':`<button type="button" data-q="${i}">${esc(q[0])}</button>`).join('');
  $('qb').onclick=e=>{const b=e.target.closest('[data-q]');if(!b)return;A.click();const q=QB[+b.dataset.q];
    if(q[0]==='Remind me…'){const box=$('ai-q');box.value='Remind me to ';box.focus();box.setSelectionRange(box.value.length,box.value.length);return}
    if(q[0]==='Get to know me'){NOTA.onboard();return}
    if(q[0]==='New note'){go('jot');setTimeout(()=>A.newNote&&A.newNote(),50);return}
    go('talk',true);NOTA.newChat();NOTA.ask(q[1])}}

// Mail only works once Google is set up; until then nobody but the owner sees buttons that lead nowhere
let CFG_=null;A.cfg=async()=>{if(!CFG_)try{CFG_=await A.backend('config')}catch(e){return {}}return CFG_};
A.hasMail=async()=>A.me.owner||!!(await A.cfg()).google;
const W={};   // cached widget data
let lastDesk=0;
async function drawDesk(force){
  if(!A.me.email)return;
  if(!force&&Date.now()-lastDesk<4000)return;lastDesk=Date.now();
  if(!$('qb').children.length)drawQB();
  const fri=new Date().getDay()===5;
  const soft=force==='soft'&&$('w-today');   // the 5-minute refresh swaps numbers in place, no "Loading" flash
  if(!soft)$('dw').innerHTML=`${firstOn()?'<section class="full first" id="w-first"></section>':''}<section class="full board5" id="w-site"><div class="ai-sh">Counting it up</div></section>
   ${fri?'<section class="full recap" id="w-recap"><h3>Weekly recap</h3><div class="ai-sh">Adding up the week</div></section>':''}
   <section class="wide" id="w-today"><h3>Today<button type="button" data-go="days">Days →</button></h3><div class="ai-sh">Loading</div></section>
   <section id="w-do"><h3>To do<button type="button" data-go="do">Do →</button></h3><div class="ai-sh">Loading</div></section>
   <section class="wide" id="w-nfl"><h3>Football<button type="button" data-go="plugs">Plugs →</button></h3><div class="ai-sh">Loading</div></section>
   <section id="w-wx"><h3>Monsey weather</h3><div class="ai-sh">Loading</div></section>
   <section id="w-z"><h3>Zmanim</h3><div class="ai-sh">Loading</div></section>
   <section id="w-inbox"><h3>Mail<button type="button" data-go="mail">Mail →</button></h3><div class="ai-sh">Loading</div></section>
   <section id="w-hot"><h3>Most read this week<button type="button" data-go="stats">Stats →</button></h3><div class="ai-sh">Loading</div></section>
   <section class="full" id="w-news" hidden><h3>Headlines</h3></section>`;
  drawFirst();
  $('dw').onclick=e=>{const s=e.target.closest('[data-first]');if(s){A.click();return firstGo(s.dataset.first)}const b=e.target.closest('[data-go]');if(b){A.click();go(b.dataset.go)}};
  const on=k=>A.prefs.plugs?A.prefs.plugs[k]!==false:true;
  const jobs=[wToday(),wSite(),wInbox(),wDo(),on('weather')?wWx():hide('w-wx'),on('zmanim')?wZ():hide('w-z'),on('nfl')?wNfl():hide('w-nfl'),wHot(),on('news')?wNews():hide('w-news')];
  if(fri)jobs.push(wRecap());
  await Promise.allSettled(jobs);
  $('dw').querySelectorAll('section>div.ai-sh').forEach(x=>{x.className='wb empty';x.textContent="Couldn't load this one. It tries again in 5 minutes."});
}
/* ---------- the first-day list: 5 things to try, for everyone but the owner. Each gets a DONE stamp, then the list goes away ---------- */
const FIRST=[['know','Let Nota get to know you','A few quick questions. Skip any you want.'],['ask','Ask Nota something','Like "how many people read #261?" or "who\'s late this week?"'],
  ['todo','Add a to-do','Type it with a day, like "call the printer Monday 3pm".'],['stats','Look at the scoreboard','Who reads the paper, live.'],['requests','See Requests','Ask Nota to change the website and it shows up here. Look at the preview, then you put it live.']];
let tryout={},freshly=new Set();   // tryout = Moe looking as Doni: nothing gets saved
const firsts=()=>A.preview?tryout:(A.prefs.first||{});
const firstOn=()=>!A.me.owner&&!!A.me.email&&!firsts().over;
const firstSave=v=>{if(A.preview){tryout=v;return}A.prefs.first=v;return A.savePrefs()};
A.did=k=>{if(!firstOn()||firsts()[k])return;freshly.add(k);firstSave({...firsts(),[k]:Date.now()});if(A.tab==='desk')drawFirst()};
function drawFirst(){
  const el=$('w-first');if(!el)return;if(!firstOn()){el.remove();return}
  const D=firsts(),n=FIRST.filter(x=>D[x[0]]).length,all=n===FIRST.length;
  el.innerHTML=`<h3>${all?'You got it. Nota is yours.':'New here? Try these'}<button type="button" data-first="over">${all?'Close':'Hide this'}</button></h3><div class="fd-n"><b>${n}</b><em>/${FIRST.length}</em></div>
    <div class="fd">${FIRST.map(([k,t,s],i)=>`<button type="button" class="fd-i${D[k]?' did':''}${freshly.has(k)?' new':''}" data-first="${k}"><i>${i+1}</i><span><b>${t}</b><small>${esc(s)}</small></span>${D[k]?'<em class="fd-s">DONE</em>':''}</button>`).join('')}</div>`;
  if(freshly.size){freshly.clear();try{NOTA.sound.stamp()}catch(e){}}
  if(all)firstSave({...D,over:Date.now()});   // it stays up for this visit, then it's gone for good
}
function firstGo(k){
  if(k==='over'){firstSave({...firsts(),over:Date.now()});const el=$('w-first');if(el)el.remove();return}
  if(k==='know')return NOTA.onboard();
  if(k==='ask'){const q=$('ai-q');q.scrollIntoView({block:'center',behavior:'smooth'});q.focus({preventScroll:true});return}
  go(k==='todo'?'do':k);if(k==='todo')setTimeout(()=>{const q=$('d-q');if(q)q.focus()},120);
}
addEventListener('nota-knew',()=>{if(!A.preview){A.prefs.knew=Date.now();A.savePrefs()}A.did('know');drawQB()});
const hide=id=>{const el=$(id);if(el)el.remove()};
const fill=(id,html)=>{const el=$(id);if(el){el.querySelector('div.ai-sh,div.wb')?.remove();el.insertAdjacentHTML('beforeend',`<div class="wb">${html}</div>`)}};
A.drawDesk=drawDesk;

async function wToday(){
  const t0=new Date();t0.setHours(0,0,0,0);const t1=new Date(t0.getTime()+2*864e5);
  const evs=(await sb.from('nota_items').select('id,title,due,ends,kind,done,data').in('kind',['event','task']).gte('due',t0.toISOString()).lt('due',t1.toISOString()).order('due')).data||[];
  let g=[];try{g=A.googleEvents?await A.googleEvents(t0,t1):[]}catch(e){}
  const paper=A.paperDates?await A.paperDates(t0,t1).catch(()=>[]):[];
  const all=[...evs.map(e=>({t:e.due,title:e.title,s:e.kind==='task'?'task':'',done:e.done,allDay:!!(e.data&&e.data.allDay)})),...g.map(e=>({t:e.start,title:e.title,s:'Google',allDay:e.allDay})),...paper.map(e=>({t:e.start,title:e.title,s:e.tag,allDay:e.allDay}))].sort((a,b)=>new Date(a.t)-new Date(b.t));
  const today=all.filter(x=>A.day(x.t)===A.day(t0)),tom=all.filter(x=>A.day(x.t)!==A.day(t0));
  const row=x=>`<div class="li${x.done?' done':''}"><span class="t">${!x.allDay&&(new Date(x.t).getHours()||new Date(x.t).getMinutes())?A.time(x.t):'all day'}</span><span>${esc(x.title)}</span><span class="s">${esc(x.s||'')}</span></div>`;
  fill('w-today',`<div class="big">${today.length}<small>${today.length===1?'thing':'things'} today</small></div>${today.map(row).join('')||'<p class="empty">Nothing on the calendar today.</p>'}${tom.length?`<div class="sec">Tomorrow</div>${tom.map(row).join('')}`:''}`);
}
/* new subscribers + website messages (these used to be one email each; now they live here) */
async function wSite(){
  const now=Date.now(),day=864e5,iso=t=>new Date(t).toISOString();
  const t0=new Date();t0.setHours(0,0,0,0);
  const [vis,subs,msgs,all]=await Promise.all([
    sb.from('visits_real').select('vid').gte('at',t0.toISOString()).limit(5000),
    sb.from('subscribers').select('name,email,created_at,shul').gte('created_at',iso(now-3*day)).order('created_at',{ascending:false}).limit(6),
    sb.from('submissions').select('id,name,kind,message,created_at').eq('done',false).order('created_at',{ascending:false}).limit(6),
    sb.from('subscribers').select('email',{count:'exact',head:true}).eq('unsubscribed',false)]);
  const people=new Set((vis.data||[]).map(v=>v.vid).filter(Boolean)).size;
  const S=subs.data||[],M=msgs.data||[];
  let b=null;for(let k=0;k<20&&!(b=window.NOTA&&NOTA.brief&&NOTA.brief());k++)await new Promise(r=>setTimeout(r,250));   // columns come from the brief talk.js already loads
  const tile=(go,n,l,x='')=>`<button type="button" class="b5${x}" data-go="${go}"><b data-n="${n}">${n}</b><span>${l}</span></button>`;
  const cols=b&&b.total?`<button type="button" class="b5 lead${b.inCount>=b.total?' full':''}" data-go="writers"><b><i data-n="${b.inCount}">${b.inCount}</i><em>/${b.total}</em></b><span>columns in for #${b.next}</span></button>`:'';
  const rows=[...M.map(m=>`<div class="li"><span class="t">${esc(A.when(m.created_at))}</span><span><b>${esc(m.name||'Someone')}</b>: ${esc(String(m.message||'').slice(0,90))}</span><span class="s">${esc(m.kind||'Message')}</span></div>`),
    ...S.map(x=>`<div class="li"><span class="t">${esc(A.when(x.created_at))}</span><span>New subscriber: <b>${esc(x.name||x.email)}</b></span><span class="s">${esc(x.shul||'')}</span></div>`)].join('');
  fill('w-site',`<div class="b5s">${cols}${tile('stats',people,people===1?'visitor today':'visitors today')}${tile('inbox',M.length,M.length===1?'message waiting':'messages waiting',M.length?' hot':'')}${tile('subscribers',all.count||0,'subscribers')}</div>${rows}`);
  countUp($('w-site'));
}
/* numbers roll up from 0 the first time you see them */
let counted=false;
function countUp(el){
  if(counted||!el||matchMedia('(prefers-reduced-motion:reduce)').matches||document.hidden)return;counted=true;
  const L=[...el.querySelectorAll('[data-n]')].map(x=>[x,+x.dataset.n]).filter(x=>x[1]>0),t0=performance.now();
  (function f(t){const p=Math.min(1,Math.max(0,(t-t0)/900)),e=1-Math.pow(1-p,3);L.forEach(([x,n])=>x.textContent=Math.round(n*e));if(p<1)requestAnimationFrame(f)})(t0);
}
async function wInbox(){
  const s=A.googleStatus?await A.googleStatus().catch(()=>null):null;
  if((!s||!s.length)&&!await A.hasMail()){$('w-inbox').hidden=true;return}
  if(!s||!s.length){fill('w-inbox',`<p class="empty" style="padding:6px 0">Connect Gmail in <b>Plugs</b> and this shows what needs you.</p><button type="button" class="btn sm" data-go="plugs">Set up Google</button>`);return}
  const m=A.mailSummary?await A.mailSummary().catch(()=>null):null;
  if(!m){fill('w-inbox','<p class="empty">Could not reach Gmail right now.</p>');return}
  $('mail-n').hidden=!m.unread;$('mail-n').textContent=m.unread;
  fill('w-inbox',`<div class="big">${m.unread}<small>unread</small></div>${(m.top||[]).slice(0,3).map(x=>`<div class="li"><span>${esc(x.from)}</span><span class="s">${esc(x.subject).slice(0,40)}</span></div>`).join('')}<div class="qb" style="margin-top:12px"><button type="button" data-ask="Do my emails">Do my emails</button></div>`);
  $('w-inbox').querySelector('[data-ask]').onclick=()=>{go('talk',true);NOTA.newChat();NOTA.ask(QB[0][1])};
}
async function wDo(){
  const r=(await sb.from('nota_items').select('id,title,due,shared,assignee,owner').eq('kind','task').eq('done',false).order('due',{ascending:true,nullsFirst:false}).limit(40)).data||[];
  const mine=r.filter(x=>!x.shared||!x.assignee||x.assignee===A.me.email);
  $('do-n').hidden=!mine.length;$('do-n').textContent=mine.length;
  fill('w-do',`<div class="big">${mine.length}<small>open</small></div>${mine.slice(0,5).map(x=>`<div class="li"><span>${esc(x.title)}</span><span class="s">${x.due?esc(A.when(x.due)):''}</span></div>`).join('')||'<p class="empty">All clear.</p>'}`);
}
async function wWx(){
  const r=await fetch('https://api.open-meteo.com/v1/forecast?latitude=41.111&longitude=-74.069&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&timezone=America%2FNew_York&forecast_days=4').then(r=>r.json());
  const wc=c=>c===0?'Clear':c<=2?'Partly cloudy':c===3?'Cloudy':c<=48?'Fog':c<=57?'Drizzle':c<=67?'Rain':c<=77?'Snow':c<=82?'Showers':c<=86?'Snow showers':'Storms';
  W.wx=r;
  fill('w-wx',`<div class="wx"><div class="big">${Math.round(r.current.temperature_2m)}°</div><div style="padding-bottom:8px">${wc(r.current.weather_code)}<br><span style="color:var(--mut);font-size:13px">H ${Math.round(r.daily.temperature_2m_max[0])}° · L ${Math.round(r.daily.temperature_2m_min[0])}°</span></div></div>
   <div class="wx"><div class="days">${r.daily.time.slice(1).map((d,i)=>`<div>${new Date(d+'T12:00').toLocaleDateString('en-US',{weekday:'short'})}<b>${Math.round(r.daily.temperature_2m_max[i+1])}°</b>${wc(r.daily.weather_code[i+1])}</div>`).join('')}</div></div>`);
}
A.hebcal=async(start,end)=>{const k=start+end;W.hc=W.hc||{};if(W.hc[k])return W.hc[k];
  const u=`https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&min=on&mod=on&nx=on&mf=on&ss=on&c=on&b=18&M=on&s=on&latitude=41.111&longitude=-74.069&tzid=America/New_York&start=${start}&end=${end}`;
  return W.hc[k]=(await fetch(u).then(r=>r.json())).items||[]};
async function wZ(){
  const [z,s]=await Promise.all([fetch(`https://www.hebcal.com/zmanim?cfg=json&latitude=41.111&longitude=-74.069&tzid=America/New_York&date=${A.day(new Date())}`).then(r=>r.json()),
    fetch('https://www.hebcal.com/shabbat?cfg=json&latitude=41.111&longitude=-74.069&tzid=America/New_York&M=on&b=18').then(r=>r.json())]);
  const t=z.times||{},row=(l,v)=>v?`<div class="li"><span class="t">${A.time(v)}</span><span>${l}</span></div>`:'';
  const cl=(s.items||[]).find(i=>i.category==='candles'),hv=(s.items||[]).find(i=>i.category==='havdalah'),pa=(s.items||[]).find(i=>i.category==='parashat');
  const list=[['Sof zman Shema (GRA)',t.sofZmanShma],['Chatzos',t.chatzot],['Shkia',t.sunset],['Tzais',t.tzeit7083deg]].filter(x=>x[1]);
  const up=list.find(x=>new Date(x[1])>new Date()),mins=up?Math.round((new Date(up[1])-Date.now())/6e4):0;
  fill('w-z',`${up?`<div class="big">${A.time(up[1])}</div><p class="nx">${esc(up[0])} · in ${mins>=60?Math.floor(mins/60)+'h '+mins%60+'m':mins+'m'}</p>`:'<p class="nx">That is all the zmanim for today.</p>'}
    ${list.filter(x=>x!==up).map(x=>`<div class="li${new Date(x[1])<new Date()?' past':''}"><span class="t">${A.time(x[1])}</span><span>${x[0]}</span></div>`).join('')}
    ${pa||cl||hv?`<div class="sec">${esc(pa?pa.title:'Shabbos')}</div>`:''}${cl?row('Candle lighting '+new Date(cl.date).toLocaleDateString('en-US',{weekday:'short'}),cl.date):''}${hv?row('Havdalah',hv.date):''}`);
}
async function wNfl(){
  if(!A.me.team){fill('w-nfl','<p style="margin:0;color:var(--mut);font-size:13.5px">Pick your team in <b>Plugs</b> → NFL.</p>');return}
  const teams=[A.me.team];
  const cards=await Promise.all(teams.map(async t=>{
    const r=await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${t}/schedule`).then(r=>r.json());
    const evs=(r.events||[]),now=Date.now();
    const last=[...evs].reverse().find(e=>new Date(e.date)<now&&e.competitions[0].status.type.completed),next=evs.find(e=>!e.competitions[0].status.type.completed);
    const g=next&&new Date(next.date)-now<5*3600e3?next:(last||next);if(!g)return '';
    const c=g.competitions[0],h=c.competitors.find(x=>x.homeAway==='home'),a=c.competitors.find(x=>x.homeAway==='away');
    const sc=x=>x.score?(x.score.displayValue??x.score):'';const st=c.status.type;
    const mid=st.completed?'FINAL':st.state==='in'?esc(st.shortDetail):new Date(g.date).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})+'<br>'+A.time(g.date);
    const tm=(x,r)=>`<div class="tm${r?' r':''}">${r?'':`<img src="${esc(x.team.logos?.[0]?.href||x.team.logo||'')}" alt="">`}${esc(x.team.shortDisplayName||x.team.abbreviation)}${r?`<img src="${esc(x.team.logos?.[0]?.href||x.team.logo||'')}" alt="">`:''}</div>`;
    return `<div class="score">${tm(a)}<div style="display:flex;gap:10px;align-items:center"><span class="pt">${sc(a)}</span><span class="mid">${mid}</span><span class="pt">${sc(h)}</span></div>${tm(h,1)}</div>
      ${next&&next!==g?`<div class="li"><span class="t">NEXT</span><span>${esc(next.shortName)}</span><span class="s">${esc(A.when(next.date))}</span></div>`:''}`;
  }));
  fill('w-nfl',cards.join(''));
}
async function wHot(){
  const {data,error}=await sb.from('visits_real').select('path,vid').eq('event','read').gte('at',new Date(Date.now()-7*864e5).toISOString()).limit(5000);if(error)throw error;
  const m=new Map();(data||[]).forEach(v=>{if(!/^\d+$/.test(v.path))return;(m.get(v.path)||m.set(v.path,new Set()).get(v.path)).add(v.vid)});
  const top=[...m].map(([k,s])=>[k,s.size]).sort((a,b)=>b[1]-a[1]||b[0]-a[0]).slice(0,5);
  if(!top.length){fill('w-hot','<p class="empty">No reads yet this week.</p>');return}
  const t=(await sb.from('issues').select('num,title').in('num',top.map(x=>+x[0]))).data||[],ti=n=>(t.find(x=>x.num===+n)||{}).title||'';
  const ppl=n=>n+(n===1?' reader':' readers');
  fill('w-hot',`<a class="hot1" href="../#${top[0][0]}" target="_blank" rel="noopener"><div class="big">#${top[0][0]}</div><p class="nx">${esc(ti(top[0][0]))} · ${ppl(top[0][1])}</p></a>${top.slice(1).map(([k,n])=>`<div class="li"><span class="t">#${k}</span><span>${esc(ti(k))}</span><span class="s">${ppl(n)}</span></div>`).join('')}`);
}
async function wNews(){
  const r=A.backend?await A.backend('news').catch(()=>null):null;
  if(!r||!r.items||!r.items.length){const n=$('w-news');if(n)n.hidden=true;return}   // blocked by a web filter or down: just leave it out
  if($('w-news'))$('w-news').hidden=false;
  fill('w-news',r.items.slice(0,6).map(x=>`<div class="li"><a href="${esc(x.link)}" target="_blank" rel="noopener" style="color:var(--text);text-decoration:none">${esc(x.title)}</a><span class="s">${esc(x.src||'')}</span></div>`).join('')+(r.stocks&&r.stocks.length?`<div class="sec">Markets</div>${r.stocks.map(s=>`<div class="li"><span class="t">${esc(s.sym)}</span><span>${esc(s.price)}</span><span class="s" style="color:${s.chg>=0?'var(--lime)':'var(--red)'}">${s.chg>=0?'+':''}${s.chg}%</span></div>`).join('')}`:''));
}
async function wRecap(){
  const wk=new Date(Date.now()-6*864e5).toISOString();
  const [done,made,notes]=await Promise.all([
    sb.from('nota_items').select('id',{count:'exact',head:true}).eq('kind','task').eq('done',true).gte('updated_at',wk),
    sb.from('nota_items').select('id',{count:'exact',head:true}).gte('created_at',wk),
    sb.from('nota_items').select('id',{count:'exact',head:true}).eq('kind','note').gte('created_at',wk)]);
  const b=window.NOTA&&NOTA.brief()||null;
  fill('w-recap',`<div class="tot" style="margin:6px 0 0"><div><div class="big">${done.count||0}</div><span>tasks done</span></div><div><div class="big">${made.count||0}</div><span>things added</span></div><div><div class="big">${notes.count||0}</div><span>notes</span></div>${b?`<div><div class="big">${b.inCount}/${b.total}</div><span>columns for #${b.next}</span></div><div><div class="big">${b.views}</div><span>views this week</span></div>`:''}</div>
    <div class="qb"><button type="button" style="border-color:#0E1116;color:#0E1116;box-shadow:4px 4px 0 #0E1116" id="recap-go">Write me the full recap</button></div>`);
  $('recap-go').onclick=()=>{go('talk',true);NOTA.newChat();NOTA.ask('Write my weekly recap: what got done this week (tasks, notes, emails), what is still open, and how the paper did (columns, subs, views). Short and punchy.')};
}

/* redraw Desk widgets when you come back to Desk (talk.js draws the greeting + brief) */
addEventListener('nota-ready',()=>{drawDesk();setInterval(()=>{if(A.tab==='desk'&&!document.hidden)drawDesk('soft')},5*60e3)});
addEventListener('load',()=>{$('smark').innerHTML=NOTA.mark;boot()});
/* Inbox badge: website messages not marked done yet */
addEventListener('nota-ready',async()=>{try{const {count}=await sb.from('submissions').select('id',{count:'exact',head:true}).eq('done',false);const b=$('ib-n');if(b){b.hidden=!count;b.textContent=count}}catch(e){}});
/* phone: the sidebar gauge is hidden, so show credits as a chip in the top bar */
addEventListener('nota-credits',e=>{const c=e.detail;let m=$('mcr');
  if(!m){m=document.createElement('button');m.type='button';m.id='mcr';m.className='mcr';m.onclick=()=>A.upgrade();document.querySelector('.brand')?.after(m)}
  const pct=c.granted?c.left/c.granted:0;m.classList.toggle('low',pct<=.25);m.innerHTML=`<b>${Math.max(0,Math.floor(c.left))}</b> credits`});
/* phone: a Menu button opens every tab, full screen */
{const side=document.querySelector('.side'),b=document.createElement('button');b.type='button';b.id='mmenu';b.textContent='Menu';b.setAttribute('aria-expanded','false');
  const set=o=>{side.classList.toggle('open',o);document.body.style.overflow=o?'hidden':'';b.textContent=o?'Close':'Menu';b.setAttribute('aria-expanded',o)};
  b.onclick=()=>set(!side.classList.contains('open'));document.querySelector('.brand').after(b);
  $('tabs').addEventListener('click',e=>{if(e.target.closest('button'))set(false)});
  addEventListener('keydown',e=>{if(e.key==='Escape')set(false)});matchMedia('(min-width:861px)').addEventListener('change',()=>set(false))}
})();
