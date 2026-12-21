/* Admin tools: Cmd+K search (finds issues, writers, columns, subscribers, inbox; Tab asks Nota)
   and the activity drawer (every change by anyone, with one-click undo). */
(()=>{
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const sb=()=>window.CC_SB;
const go=v=>{const b=document.querySelector(`[data-go="${v}"]`);if(b)b.click()};
const ago=t=>{const s=(Date.now()-new Date(t))/1e3;return s<60?'just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric'})};
const like=q=>`%${q.replace(/[%_,()]/g,' ')}%`;

/* ================= Cmd+K search ================= */
let box=null,sel=0,items=[],timer=0,run=0;
function open(){
  if(box)return box.querySelector('input').focus();
  box=document.createElement('div');box.className='k-search';
  box.innerHTML=`<div class="k-in"><input placeholder="Search issues, writers, columns, subscribers, inbox…" aria-label="Search everything"><div class="k-hint mono">Enter to open · Tab to ask Nota · Esc to close</div><div class="k-res"></div></div>`;
  document.body.append(box);const inp=box.querySelector('input');inp.focus();
  box.onclick=e=>{if(e.target===box)close()};
  inp.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>find(inp.value.trim()),220)};
  inp.onkeydown=e=>{
    if(e.key==='Escape')close();
    else if(e.key==='Tab'){e.preventDefault();const q=inp.value.trim();if(q&&window.notaAsk){close();window.notaAsk(q)}}
    else if(e.key==='ArrowDown'){e.preventDefault();mark(sel+1)}
    else if(e.key==='ArrowUp'){e.preventDefault();mark(sel-1)}
    else if(e.key==='Enter'){e.preventDefault();if(items[sel])pickItem(items[sel])}
  };
  find('');
}
function close(){if(box){box.remove();box=null}}
function mark(i){const r=box.querySelectorAll('.k-it');if(!r.length)return;sel=(i+r.length)%r.length;r.forEach((x,k)=>x.classList.toggle('on',k===sel));r[sel].scrollIntoView({block:'nearest'})}
function pickItem(it){close();it.go()}
async function find(q){
  const me=++run,res=box&&box.querySelector('.k-res');if(!res)return;
  if(!q){res.innerHTML='<div class="k-empty">Type to search everything. Press <b>Tab</b> to ask Nota instead.</div>';items=[];return}
  const n=parseInt(q.replace('#',''),10),L=like(q);
  const [is,ws,ps,ss,ib]=await Promise.all([
    isNaN(n)?sb().from('issues').select('num,title,date,published').ilike('title',L).order('num',{ascending:false}).limit(6):sb().from('issues').select('num,title,date,published').eq('num',n).limit(1),
    sb().from('writers').select('id,name,col,active').or(`name.ilike.${L},col.ilike.${L}`).limit(6),
    sb().from('writer_posts').select('id,writer_id,issue,title,body,final').or(`body.ilike.${L},final.ilike.${L},title.ilike.${L}`).order('created_at',{ascending:false}).limit(8),
    sb().from('subscribers').select('email,name,shul,unsubscribed').or(`email.ilike.${L},name.ilike.${L},shul.ilike.${L}`).limit(6),
    sb().from('submissions').select('id,name,kind,message,done').or(`name.ilike.${L},message.ilike.${L}`).order('created_at',{ascending:false}).limit(5)]);
  if(me!==run||!box)return;
  const wname={};(await sb().from('writers').select('id,name').in('id',[...new Set((ps.data||[]).map(p=>p.writer_id))])).data?.forEach(w=>wname[w.id]=w.name);
  const snip=(t)=>{t=String(t||'');const i=t.toLowerCase().indexOf(q.toLowerCase());if(i<0)return esc(t.slice(0,90));const a=Math.max(0,i-40);return (a?'…':'')+esc(t.slice(a,i))+'<mark>'+esc(t.slice(i,i+q.length))+'</mark>'+esc(t.slice(i+q.length,i+q.length+60))+'…'};
  items=[];const groups=[];
  const add=(label,list)=>{if(list.length){groups.push(`<div class="k-g">${label}</div>`+list.map(x=>{items.push(x);return `<button type="button" class="k-it" data-i="${items.length-1}"><b>${x.t}</b><span>${x.s}</span></button>`}).join(''))}};
  add('Issues',(is.data||[]).map(i=>({t:`#${i.num} ${esc(i.title||'')}`,s:`${i.date||''} · ${i.published?'live':'draft'}`,go:()=>{go('list');setTimeout(()=>window.openIssue&&window.openIssue(i.num),300)}})));
  add('Writers',(ws.data||[]).map(w=>({t:esc(w.name),s:esc(w.col||'')+(w.active?'':' · off'),go:()=>go('writers')})));
  add('Inside columns',(ps.data||[]).map(p=>({t:`${esc(wname[p.writer_id]||'Writer')} · #${p.issue}${p.title?' · '+esc(p.title):''}`,s:snip(p.final||p.body),go:()=>go('writers')})));
  add('Subscribers',(ss.data||[]).map(x=>({t:esc(x.name||x.email),s:esc(x.email)+(x.shul?' · '+esc(x.shul):'')+(x.unsubscribed?' · left':''),go:()=>go('subs')})));
  add('Inbox',(ib.data||[]).map(x=>({t:`${esc(x.name)} · ${esc(x.kind)}`,s:snip(x.message),go:()=>go('inbox')})));
  items.push({go:()=>window.notaAsk&&window.notaAsk(q)});
  groups.push(`<div class="k-g">Nota</div><button type="button" class="k-it nota" data-i="${items.length-1}"><b>Ask Nota: "${esc(q)}"</b><span class="mono">Tab</span></button>`);
  res.innerHTML=groups.join('');
  res.querySelectorAll('.k-it').forEach(b=>{b.onclick=()=>pickItem(items[+b.dataset.i]);b.onmouseenter=()=>mark(+b.dataset.i)});
  sel=0;mark(0);
}
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!$('nav').hidden){e.preventDefault();box?close():open()}});

/* ================= activity drawer ================= */
const NAMES={issues:'Issue',writers:'Writer',writer_posts:'Column',settings:'Setting',submissions:'Inbox message'};
const HIDE=['created_at','seen_at','updated_at','notified_at','welcomed_at','last_event','last_at','emailed_at','pin','pin_hash','token'];
function label(a){
  const row=a.after||a.before||{};
  const name=a.tbl==='issues'?`#${a.row_id}`:a.tbl==='settings'?a.row_id:a.tbl==='writers'?(row.name||''):a.tbl==='writer_posts'?`#${row.issue||''}`:(row.name||'');
  if(a.op==='INSERT')return `Added ${NAMES[a.tbl]||a.tbl} ${esc(name)}`;
  if(a.op==='DELETE')return `Deleted ${NAMES[a.tbl]||a.tbl} ${esc(name)}`;
  const ch=Object.keys(a.after||{}).filter(k=>!HIDE.includes(k)&&JSON.stringify((a.after||{})[k])!==JSON.stringify((a.before||{})[k]));
  return `Changed ${NAMES[a.tbl]||a.tbl} ${esc(name)}${ch.length?`: <span class="mono">${ch.map(esc).join(', ')}</span>`:''}`;
}
async function drawer(){
  let d=$('act-d');if(d){d.remove();return}
  d=document.createElement('aside');d.id='act-d';d.className='act-d';
  d.innerHTML='<div class="act-top"><b>Activity</b><button type="button" class="x">Close</button></div><div class="act-list"><p class="hint">Loading…</p></div>';
  document.body.append(d);d.querySelector('.x').onclick=()=>d.remove();
  const {data,error}=await sb().from('activity_log').select('*').order('at',{ascending:false}).limit(100);
  const list=d.querySelector('.act-list');
  if(error){list.innerHTML=`<p class="hint">${esc(error.message)}</p>`;return}
  if(!data.length){list.innerHTML='<p class="hint">Nothing yet. Every change from now on shows up here.</p>';return}
  list.innerHTML=data.map(a=>`<div class="act-i ${a.undone_at?'undone':''}"><div class="act-h"><span class="act-v ${esc(a.via)}">${a.via==='nota'?'Nota':a.via==='robot'?'Robot':a.via==='undo'?'Undo':'Admin'}</span><span class="mono">${esc((a.who||'').split('@')[0])} · ${ago(a.at)}</span></div><p>${label(a)}</p>${a.undone_at?`<span class="mono act-u">Undone by ${esc((a.undone_by||'').split('@')[0])}</span>`:a.via!=='undo'?`<button type="button" data-u="${a.id}">Undo</button>`:''}</div>`).join('');
  list.querySelectorAll('[data-u]').forEach(b=>b.onclick=async()=>{
    if(!b.dataset.armed){b.dataset.armed=1;b.textContent='Click again to undo';b.classList.add('arm');setTimeout(()=>{if(b.isConnected){delete b.dataset.armed;b.textContent='Undo';b.classList.remove('arm')}},4000);return}
    b.disabled=true;const r=await sb().rpc('undo_activity',{aid:+b.dataset.u});b.textContent=r.error?'Failed: '+r.error.message:r.data;
    if(!r.error)setTimeout(()=>{d.remove();drawer()},900);
  });
}
window.addEventListener('load',()=>{
  const s=$('srch-b'),a=$('act-b');if(s)s.onclick=open;if(a)a.onclick=drawer;
  window.openActivity=drawer;
});
})();
