/* NOTA v2: the simple tabs. Jot (notes), Do (to-do), People (contacts), Money, Later (saved links), Plugs (plugins). */
(()=>{
const A=window.NA,{$,esc,sb}=A;
const ph=(h,p,tools='')=>`<div class="ph"><div><h1>${h}</h1>${p?`<p>${p}</p>`:''}</div><div class="tools">${tools}</div></div>`;
A.backend=async(action,body={})=>{const {data,error}=await sb.functions.invoke('nota',{body:{action,...body}});if(error){let j={};try{j=await error.context.json()}catch(e){}throw new Error(j.error||error.message)}
  if(A.preview&&data){   // "see it as Doni": drop the owner-only parts of the answer
    if(action==='credits'){const d=(data.people||[]).find(p=>p.email!==A.me.email)||data;return {left:d.left,granted:d.granted,used:d.granted-d.left,packs:data.packs,owner:false}}
    if(action==='pin_status')return {owner:false,people:data.people.filter(p=>p.email===A.me.email)};
    if(action==='code_requests')return {...data,owner:false}}
  return data};

/* plain-words dates: "tomorrow 3pm", "friday", "jan 5 at noon", "12/25", "in 2 weeks", "3pm" (Nota does the hard ones in Talk).
   Gives back {due, title, timed}; timed = they said a time, not just a day. No time said = 9am. */
A.parseWhen=txt=>{
  const now=new Date(),used=[];let d=null,m,s=' '+txt.toLowerCase().replace(/[,;]/g,' ')+' ';
  const take=re=>{const x=s.match(re);if(!x)return null;used.push(x[0].trim());s=s.replace(x[0],' ');return x};
  const dayAt=n=>{const x=new Date(now);x.setDate(x.getDate()+n);x.setHours(9,0,0,0);return x};
  const MON=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'],MRE='(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  const date=(mo,da,y)=>{const x=new Date(y||now.getFullYear(),mo,da,9);if(x.getMonth()!==mo)return null;   // 2/31 isn't a day
    if(!y&&new Date(x).setHours(23,59,59)<now)x.setFullYear(x.getFullYear()+1);return x};   // today still counts as today
  const yr=y=>y?(+y<100?2000+ +y:+y):0;
  // the time first, so "3pm" alone works too
  let h=null,mi=0;
  if((m=take(/ (?:at |by )?(\d{1,2})(?::([0-5]\d))? ?(am|pm|a\.m\.|p\.m\.) /))&&+m[1]>=1&&+m[1]<=12){h=+m[1]%12+(m[3][0]==='p'?12:0);mi=+(m[2]||0)}
  else if((m=take(/ (?:at |by )?(noon|midnight) /))){h=m[1]==='noon'?12:0}
  else if((m=take(/ (?:at |by )([01]?\d|2[0-3]):([0-5]\d) /))){h=+m[1];mi=+m[2];if(h>=1&&h<=6)h+=12}   // "at 5:30" = afternoon
  // the day
  if((m=take(/ (today|tonight) /))){d=dayAt(0);if(m[1]==='tonight'){if(h===null)h=20;else if(h>0&&h<12&&!/am|a\.m/.test(used[0]))h+=12}}
  else if(take(/ (?:tomorrow|tmrw|tommorow|tomorow) /))d=dayAt(1);
  else if((m=take(/ in (\d+|a) (day|week)s? /)))d=dayAt((m[1]==='a'?1:+m[1])*(m[2]==='week'?7:1));
  else if(take(/ next week /))d=dayAt(7);
  else if((m=s.match(new RegExp(' (?:on |by )?'+MRE+' (\\d{1,2})(?:st|nd|rd|th)?(?: (20\\d\\d))? ')))&&(d=date(MON.indexOf(m[1].slice(0,3)),+m[2],yr(m[3]))))used.push(m[0].trim());
  else if((m=s.match(/ (?:on |by )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))? /))&&+m[1]>=1&&+m[1]<=12&&(d=date(+m[1]-1,+m[2],yr(m[3]))))used.push(m[0].trim());
  else if((m=take(/ (?:on |by |next |this )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|shabbos|motzei shabbos|mon|tues?|wed|thurs?|fri) /))){
    const mz=m[1]==='motzei shabbos',k=mz||m[1]==='shabbos'?6:['sun','mon','tue','wed','thu','fri','sat'].indexOf(m[1].slice(0,3));let n=(k-now.getDay()+7)%7;if(n===0)n=7;d=dayAt(n);if(mz&&h===null)h=20}
  if(!d&&h!==null){d=dayAt(0);d.setHours(h,mi,0,0);if(d<now)d.setDate(d.getDate()+1)}   // just a time: the next time it's that time
  if(d&&h!==null)d.setHours(h,mi,0,0);
  if(!d)return {due:null,title:txt,timed:false};
  let title=' '+txt.replace(/[,;]/g,' ')+' ';used.forEach(w=>{title=title.replace(new RegExp('\\s'+w.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&').replace(/ /g,'\\s+')+'(?=\\s)','i'),' ')});
  return {due:d,title:title.replace(/\s+/g,' ').trim()||txt,timed:h!==null};
};
let ADMINS=null;
A.admins=async()=>ADMINS||(ADMINS=((await sb.from('admins').select('email')).data||[]).map(x=>x.email.toLowerCase()));
const nm=e=>!e?'':e===A.me.email?'You':e.split('@')[0];

/* ================= Jot ================= */
let jotF='all';
A.render.jot=async el=>{
  el.innerHTML=ph('Jot','Quick notes that open into full pages. Shared notes show up for the other admins too.','<button type="button" class="btn" id="j-new">New page</button>')+
    `<form class="addbar" id="j-add"><input id="j-q" placeholder="Jot something down… (Enter saves)" autocomplete="off"><button class="btn">Save</button></form>
     <div class="chips" id="j-ch">${[['all','All'],['mine','Mine'],['shared','Shared'],['pin','Pinned']].map(c=>`<button type="button" data-f="${c[0]}" class="${jotF===c[0]?'on':''}">${c[1]}</button>`).join('')}</div><div class="grid" id="j-g"><div class="ai-sh">Loading</div></div>`;
  $('j-new').onclick=()=>A.newNote();
  $('j-add').onsubmit=async e=>{e.preventDefault();const v=$('j-q').value.trim();if(!v)return;const [t,...rest]=v.split(/(?<=[.!?])\s|\n/);await A.add({kind:'note',title:t.slice(0,120),body:rest.join(' ')});$('j-q').value='';A.click();drawJot()};
  $('j-ch').onclick=e=>{const b=e.target.closest('[data-f]');if(!b)return;jotF=b.dataset.f;A.render.jot(el)};
  drawJot();
};
async function drawJot(){
  let r=await A.items('note');
  if(jotF==='mine')r=r.filter(x=>x.owner===A.me.email&&!x.shared);if(jotF==='shared')r=r.filter(x=>x.shared);if(jotF==='pin')r=r.filter(x=>x.pinned);
  r.sort((a,b)=>(b.pinned-a.pinned)||new Date(b.updated_at)-new Date(a.updated_at));
  $('j-g').innerHTML=r.map(n=>`<div class="sticky${n.pinned?' pin':''}" data-id="${n.id}"><b>${esc(n.title||'Untitled')}</b><p>${esc(n.body)}</p><div class="m"><span>${new Date(n.updated_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span>${n.shared?'<span class="sh">shared</span>':''}${n.owner!==A.me.email?`<span>${esc(nm(n.owner))}</span>`:''}</div></div>`).join('')||'<p class="empty">No notes yet. Type one above, or tell Nota <b>"note: …"</b> in Talk.</p>';
  $('j-g').onclick=e=>{const c=e.target.closest('[data-id]');if(c)openNote(r.find(x=>x.id==c.dataset.id))};
}
async function openNote(n){
  const v=await A.editor({title:n?'Page':'New page',del:!!n,fields:[{k:'title',type:'title',label:'Title'},{k:'body',type:'big',label:'Write anything…'},{k:'pinned',type:'check',label:'Pin to top'},{k:'shared',type:'check',label:'Share with the other admins (paper stuff)'}],values:n||{}});
  if(!v)return;if(v.__delete){await A.del(n.id);drawJot();return}
  const row={title:v.title.trim()||'Untitled',body:v.body,pinned:v.pinned,shared:v.shared};
  n?await A.upd(n.id,row):await A.add({kind:'note',...row});if(A.tab==='jot')drawJot();else A.toast('Saved to Jot');
}
A.newNote=()=>openNote(null);

/* ================= Do ================= */
A.render.do=async el=>{
  el.innerHTML=ph('Do','Type it in plain words: <b>"call the printer friday 3pm"</b>. Check it off for the stamp.','<label class="tg" style="display:flex;gap:6px;align-items:center;font-size:13px;color:var(--mut)"><input type="checkbox" id="d-shared" style="width:auto">Paper task (shared)</label>')+
   `<form class="addbar" id="d-add"><input id="d-q" placeholder="Add a task… (Enter saves)" autocomplete="off"><button class="btn">Add</button></form><div id="d-l"><div class="ai-sh">Loading</div></div>`;
  $('d-add').onsubmit=async e=>{e.preventDefault();const v=$('d-q').value.trim();if(!v)return;const p=A.parseWhen(v);
    await A.add({kind:'task',title:p.title,due:p.due?p.due.toISOString():null,shared:$('d-shared').checked});$('d-q').value='';A.click();drawDo()};
  drawDo();
};
async function drawDo(){
  const r=await A.items('task',{order:'due',asc:true});
  const open=r.filter(x=>!x.done),done=r.filter(x=>x.done).sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at)).slice(0,15);
  const t0=new Date();t0.setHours(0,0,0,0);const t1=new Date(t0.getTime()+864e5);
  const g={Overdue:[],Today:[],Upcoming:[],'No date':[],'Paper tasks':[]};
  open.forEach(x=>{if(x.shared){g['Paper tasks'].push(x);return}if(!x.due)g['No date'].push(x);else if(new Date(x.due)<t0)g.Overdue.push(x);else if(new Date(x.due)<t1)g.Today.push(x);else g.Upcoming.push(x)});
  const row=x=>`<div class="row" data-id="${x.id}"><input type="checkbox" class="ck" ${x.done?'checked':''} aria-label="Done"><div class="main"><b>${esc(x.title)}</b><span>${[x.due?A.when(x.due):'',x.shared&&x.assignee?'for '+nm(x.assignee):'',x.shared&&x.owner!==A.me.email?'from '+nm(x.owner):'',x.body].filter(Boolean).map(esc).join(' · ')}</span></div>${x.due&&new Date(x.due)<t0&&!x.done?'<span class="tag red">late</span>':''}${x.shared?'<span class="tag lime">paper</span>':''}<button type="button" class="x" data-e>Edit</button></div>`;
  const out=Object.entries(g).filter(([k,v])=>v.length).map(([k,v])=>`<div class="sec">${k} · ${v.length}</div>${v.map(row).join('')}`).join('');
  $('d-l').innerHTML=(out||'<p class="empty">Nothing to do. Add one above, or tell Nota <b>"remind me to…"</b></p>')+(done.length?`<div class="sec">Done</div>${done.map(x=>row(x).replace('class="row"','class="row" style="opacity:.5"')).join('')}`:'');
  $('d-l').onclick=async e=>{const rw=e.target.closest('[data-id]');if(!rw)return;const x=r.find(i=>i.id==rw.dataset.id);
    if(e.target.classList.contains('ck')){const v=e.target.checked;if(v)A.stamp(rw);await A.upd(x.id,{done:v});setTimeout(drawDo,v?900:0);return}
    if(e.target.closest('[data-e]'))editTask(x)};
}
async function editTask(x){
  const adm=await A.admins();
  const v=await A.editor({title:'Task',del:true,fields:[{k:'title',type:'title',label:'Task'},{k:'due',type:'datetime-local',label:'Due'},{k:'assignee',type:'select',label:'For (paper tasks)',options:[['','Anyone'],...adm.map(e=>[e,nm(e)])]},{k:'shared',type:'check',label:'Paper task (other admins see it)'},{k:'body',type:'area',label:'Notes'}],values:{...x,due:A.dt(x.due)}});
  if(!v)return;if(v.__delete){await A.del(x.id);drawDo();return}
  await A.upd(x.id,{title:v.title,due:v.due?new Date(v.due).toISOString():null,assignee:v.assignee||null,shared:v.shared,body:v.body});drawDo();
}

/* ================= People ================= */
let pq='';
A.render.people=async el=>{
  el.innerHTML=ph('People','Writers and sponsors come in from the paper. Add anyone else. Nota remembers notes about people.','<button type="button" class="btn" id="pp-new">Add person</button>')+
   `<div class="addbar"><input id="pp-q" placeholder="Search people…" value="${esc(pq)}" autocomplete="off"></div><div id="pp-l"><div class="ai-sh">Loading</div></div>`;
  $('pp-new').onclick=()=>editPerson(null);
  $('pp-q').oninput=e=>{pq=e.target.value;drawPeople()};
  drawPeople();
};
let PEOPLE=null;
async function loadPeople(){
  const [mine,ws,sp]=await Promise.all([A.items('contact',{order:'title',asc:true}),sb.from('writers').select('id,name,col,email,active').eq('active',true).order('name'),sb.from('settings').select('value').eq('key','sponsors').maybeSingle()]);
  const unz=v=>{try{return v&&typeof v.z==='string'?JSON.parse(decodeURIComponent(escape(atob(v.z)))):v}catch(e){return v}};   // sponsors are saved scrambled
  const seen=new Set(),ads=((unz((sp.data||{}).value)||{}).ads||[]).filter(a=>a.name&&!seen.has(a.name.toLowerCase())&&seen.add(a.name.toLowerCase()));
  const byName=new Map();(ws.data||[]).forEach(w=>{const k=(w.name||'').trim().toLowerCase();if(!k)return;const o=byName.get(k)||{src:'Writer',title:w.name,cols:[],email:w.email};if(w.col)o.cols.push(w.col);if(!o.email&&w.email)o.email=w.email;byName.set(k,o)});   // one row per column -> one per person
  const paper=[...[...byName.values()].map(o=>({src:'Writer',title:o.title,sub:o.cols.join(', ')||'Editor',email:o.email})),...ads.map(a=>({src:'Sponsor',title:a.name,sub:a.info||''}))];
  return PEOPLE={mine,paper};
}
async function drawPeople(){
  const {mine,paper}=PEOPLE||await loadPeople();const q=pq.toLowerCase();
  const hit=x=>!q||JSON.stringify(x).toLowerCase().includes(q);
  const m=mine.filter(hit),p=paper.filter(hit);
  $('pp-l').innerHTML=(m.length?`<div class="sec">Your people · ${m.length}</div>${m.map(x=>`<div class="row" data-id="${x.id}"><div class="main"><b>${esc(x.title)}</b><span>${[x.data.role,x.data.email,x.data.phone,x.body].filter(Boolean).map(esc).join(' · ')}</span></div>${x.shared?'<span class="tag lime">shared</span>':''}<button type="button" class="x">Edit</button></div>`).join('')}`:'')+
    (p.length?`<div class="sec">From the paper · ${p.length}</div>${p.map((x,i)=>`<div class="row" data-p="${i}"><div class="main"><b>${esc(x.title)}</b><span>${[x.sub,x.email].filter(Boolean).map(esc).join(' · ')}</span></div><span class="tag">${x.src}</span><button type="button" class="x">Save</button></div>`).join('')}`:'')||
    '<p class="empty">Nobody matches.</p>';
  $('pp-l').onclick=e=>{const r=e.target.closest('[data-id]');if(r)return editPerson(m.find(x=>x.id==r.dataset.id));
    const pr=e.target.closest('[data-p]');if(pr){const x=p[+pr.dataset.p];editPerson(null,{title:x.title,role:x.src+(x.sub?': '+x.sub:''),email:x.email||''})}};
}
async function editPerson(x,pre={}){
  const d=x?{title:x.title,body:x.body,shared:x.shared,...x.data}:pre;
  const v=await A.editor({title:x?'Person':'Add person',del:!!x,fields:[{k:'title',type:'title',label:'Name'},{k:'email',label:'Email',type:'email'},{k:'phone',label:'Phone'},{k:'role',label:'Who they are (writer, sponsor, friend…)'},{k:'birthday',label:'Birthday',type:'date'},{k:'body',type:'area',label:'Notes (Nota reads these)'},{k:'shared',type:'check',label:'Share with the other admins'}],values:d});
  if(!v)return;if(v.__delete){await A.del(x.id);PEOPLE=null;drawPeople();return}
  const row={title:v.title.trim()||'No name',body:v.body,shared:v.shared,data:{email:v.email,phone:v.phone,role:v.role,birthday:v.birthday}};
  x?await A.upd(x.id,row):await A.add({kind:'contact',...row});PEOPLE=null;drawPeople();
}

/* ================= Money ================= */
let mf='paper';
A.render.money=async el=>{
  el.innerHTML=ph('Money','Paper money is shared with the other admins. Your own money is only yours. Typed in by hand, no bank connection.','<button type="button" class="btn" id="mo-new">Add</button>')+
   `<div class="chips" id="mo-ch">${[['paper','Paper'],['mine','Mine'],['owed','Sponsors who owe'],['nota','Nota costs']].map(c=>`<button type="button" data-f="${c[0]}" class="${mf===c[0]?'on':''}">${c[1]}</button>`).join('')}</div><div id="mo-l"><div class="ai-sh">Loading</div></div>`;
  $('mo-new').onclick=()=>editMoney(null);
  $('mo-ch').onclick=e=>{const b=e.target.closest('[data-f]');if(!b)return;mf=b.dataset.f;A.render.money(el)};
  drawMoney();
};
async function drawMoney(){
  if(mf==='nota'){
    const since=A.day(new Date(Date.now()-90*864e5));const r=(await sb.from('nota_usage').select('day,who,cents').gte('day',since).order('day',{ascending:false})).data||[];
    const mo=A.day(new Date()).slice(0,7),sum=f=>r.filter(f).reduce((a,x)=>a+Number(x.cents),0);
    $('mo-l').innerHTML=`<div class="tot"><div><div class="big">${A.money(sum(x=>x.day===A.day(new Date()))/100)}</div><span>today</span></div><div><div class="big">${A.money(sum(x=>x.day.startsWith(mo))/100)}</div><span>this month</span></div><div><div class="big">${A.money(sum(()=>true)/100)}</div><span>90 days</span></div></div>`+
      r.slice(0,40).map(x=>`<div class="row"><div class="main"><b>${esc(x.day)}</b><span>${esc(nm(x.who))}</span></div><span class="mono">${A.money(x.cents/100)}</span></div>`).join('');return}
  let r=await A.items('money',{order:'due'});
  if(mf==='paper')r=r.filter(x=>x.shared);if(mf==='mine')r=r.filter(x=>!x.shared);if(mf==='owed')r=r.filter(x=>x.shared&&x.data.status==='owed');
  const amt=x=>(+x.data.amount||0)*(x.data.dir==='out'?-1:1);
  const inn=r.filter(x=>x.data.dir!=='out'&&x.data.status!=='owed').reduce((a,x)=>a+amt(x),0),out=-r.filter(x=>x.data.dir==='out').reduce((a,x)=>a+amt(x),0),owed=r.filter(x=>x.data.status==='owed').reduce((a,x)=>a+(+x.data.amount||0),0);
  $('mo-l').innerHTML=`<div class="tot"><div><div class="big">${A.money(inn)}</div><span>in</span></div><div><div class="big red">${A.money(out)}</div><span>out</span></div><div><div class="big">${A.money(inn-out)}</div><span>left</span></div>${owed?`<div><div class="big" style="color:#F6E58D">${A.money(owed)}</div><span>still owed</span></div>`:''}</div>`+
    (r.map(x=>`<div class="row" data-id="${x.id}"><div class="main"><b>${esc(x.title)}</b><span>${[x.due?new Date(x.due).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'',x.data.cat,x.body].filter(Boolean).map(esc).join(' · ')}</span></div>${x.data.status==='owed'?'<span class="tag" style="background:#3A3410;color:#F6E58D">owes</span>':''}<span class="mono" style="color:${x.data.dir==='out'?'var(--red)':'var(--lime)'}">${x.data.dir==='out'?'-':'+'}${A.money(+x.data.amount||0).replace('$','$')}</span><button type="button" class="x">Edit</button></div>`).join('')||'<p class="empty">Nothing here yet. Click <b>Add</b>, or tell Nota "Kaplan paid $50 for an ad".</p>');
  $('mo-l').onclick=e=>{const rw=e.target.closest('[data-id]');if(rw)editMoney(r.find(x=>x.id==rw.dataset.id))};
}
async function editMoney(x){
  const d=x?{title:x.title,body:x.body,shared:x.shared,due:A.dt(x.due),...x.data}:{shared:mf!=='mine',dir:'in',status:'paid',due:A.dt(new Date())};
  const v=await A.editor({title:x?'Money':'Add money',del:!!x,fields:[{k:'title',type:'title',label:'What (e.g. Kaplan ad, printing)'},{k:'amount',label:'Amount ($)',type:'number',step:'0.01'},{k:'dir',type:'select',label:'Type',options:[['in','Money in'],['out','Money out']]},{k:'status',type:'select',label:'Status',options:[['paid','Paid'],['owed','Still owed']]},{k:'cat',label:'Category (ads, printing, personal…)'},{k:'due',type:'datetime-local',label:'Date'},{k:'body',type:'area',label:'Notes'},{k:'shared',type:'check',label:'Paper money (other admins see it)'}],values:d});
  if(!v)return;if(v.__delete){await A.del(x.id);drawMoney();return}
  const row={title:v.title||'Money',body:v.body,shared:v.shared,due:v.due?new Date(v.due).toISOString():null,data:{amount:+v.amount||0,dir:v.dir,status:v.status,cat:v.cat}};
  x?await A.upd(x.id,row):await A.add({kind:'money',...row});drawMoney();
}

/* ================= Later (saved links) ================= */
A.render.later=async el=>{
  const bm=`javascript:(()=>{location.href='${location.origin}/nota/?save='+encodeURIComponent(location.href)+'&t='+encodeURIComponent(document.title)})()`;
  el.innerHTML=ph('Later','Save links to read later. Nota reads them and gives you the short version.',`<a class="btn alt sm" href="${esc(bm)}" title="Drag me to your bookmarks bar" onclick="event.preventDefault();NA.toast('Drag this button up to your bookmarks bar, then click it on any page to save it here.')">Save to Nota (drag to bookmarks)</a>`)+
   `<form class="addbar" id="lt-add"><input id="lt-q" placeholder="Paste a link…" autocomplete="off"><button class="btn">Save</button></form>
    <p class="empty" style="padding:0 0 14px;font-size:13.5px">Or email yourself a link with <b>nota</b> in the subject. It gets saved next time you say "do my emails".</p><div id="lt-l"><div class="ai-sh">Loading</div></div>`;
  $('lt-add').onsubmit=async e=>{e.preventDefault();const v=$('lt-q').value.trim();if(!/^https?:\/\//.test(v)){A.toast('Paste a full link (https://…)');return}
    await A.add({kind:'link',title:v.replace(/^https?:\/\/(www\.)?/,'').slice(0,90),data:{url:v}});$('lt-q').value='';A.click();drawLater()};
  drawLater();
};
async function drawLater(){
  const r=await A.items('link',{order:'created_at'});
  const open=r.filter(x=>!x.done),read=r.filter(x=>x.done);
  const row=x=>`<div class="row" data-id="${x.id}"><input type="checkbox" class="ck" ${x.done?'checked':''} aria-label="Read"><div class="main"><b><a href="${esc(x.data.url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none">${esc(x.title)}</a></b><span>${esc(x.data.summary||x.data.url)}</span></div><button type="button" class="x" data-s>${x.data.summary?'Re-sum':'Sum it up'}</button><button type="button" class="x" data-d>Delete</button></div>`;
  $('lt-l').innerHTML=(open.map(row).join('')||'<p class="empty">Nothing saved.</p>')+(read.length?`<div class="sec">Read</div>${read.map(row).join('')}`:'');
  $('lt-l').onclick=async e=>{const rw=e.target.closest('[data-id]');if(!rw)return;const x=r.find(i=>i.id==rw.dataset.id);
    if(e.target.classList.contains('ck')){if(e.target.checked)A.stamp(rw,'READ');await A.upd(x.id,{done:e.target.checked});setTimeout(drawLater,600)}
    if(e.target.closest('[data-d]')){await A.del(x.id);drawLater()}
    if(e.target.closest('[data-s]')){A.go('talk',true);NOTA.newChat();NOTA.ask(`Read this link and sum it up in 3 short bullets, then save the summary on my saved link #${x.id}: ${x.data.url}`)}};
}
/* the bookmark button sends you here with ?save= */
addEventListener('nota-ready',async()=>{const p=new URLSearchParams(location.search);const u=p.get('save');if(!u)return;
  history.replaceState(null,'',location.pathname+'#later');await A.add({kind:'link',title:(p.get('t')||u).slice(0,120),data:{url:u}});A.toast('Saved to Later');A.go('later')});

/* ================= Plugs ================= */
const PLUGS=[
  {k:'google',n:'Google',d:'Gmail, Calendar, Drive and Contacts. Do-my-emails, events on Days, find docs. Nota always asks before sending.',google:true},
  {k:'brief',n:'Morning email',d:'A scoreboard email at 7am: weather, zmanim, your to-dos, columns in, site visitors, new subscribers and messages. Sundays add the week.'},
  {k:'nfl',n:'NFL',d:'Live scores and schedules on Desk and Days. Pick your team.',team:true},
  {k:'weather',n:'Weather',d:'Monsey weather on Desk.'},
  {k:'zmanim',n:'Zmanim',d:'Daily zmanim, candle lighting and Yom Tov on Desk and Days (Hebcal).'},
  {k:'news',n:'News + stocks',d:'Top headlines and a few markets on Desk.'},
  {k:'sefaria',n:'Sefaria',d:'Nota can look up any pasuk, Rashi, Mishna or Gemara. Great for a dvar torah.'},
  {k:'web',n:'Web search',d:'Nota can search the web and read pages when it needs to.'},
  {k:'code',n:'Code changes',d:'Ask Nota to change the website ("take away the picture on the writers page"). It writes the change as a request. Look at the preview, then Accept puts it live.',setup:['GitHub → Settings → Developer settings → Fine-grained tokens','Only the Community-Corner repo; Contents + Pull requests: Read and write','Add it in Supabase as GITHUB_TOKEN (with Moe)']},
  {k:'computer',n:'Computer use',d:'Nota drives a cloud Chrome to use websites with no plugin. You watch it live; it asks before logging in, buying or submitting.',setup:['Make a free Steel account (steel.dev): $30 free credit','Create an API key there','Add it in Supabase as STEEL_API_KEY (with Moe)']},
  {k:'spotify',n:'Spotify',d:"What you're playing and making playlists.",setup:['Make a Spotify developer app (developer.spotify.com)','Add the Client ID and secret in Supabase (with Moe)']},
  {k:'canva',n:'Canva',d:'Make flyers and ads for the paper.',setup:['Make a Canva developer integration','Add its keys in Supabase (with Moe)']},
];
A.plugOn=k=>!A.prefs.plugs||A.prefs.plugs[k]!==false;
A.render.plugs=async el=>{
  el.innerHTML=ph('Plugs',A.me.owner?'Turn Nota\'s add-ons on and off. Some need a one-time setup.':'Turn Nota\'s add-ons on and off.','<button type="button" class="btn alt" id="in-again">Watch the intro</button>')+`<div class="plugs" id="pl"></div>`;$('in-again').onclick=()=>INTRO.run('again');
  let gs=[],gerr=null;try{gs=await A.googleStatus()}catch(e){gerr=e.message}
  let cfg={};try{cfg=await A.backend('config')}catch(e){}
  $('pl').innerHTML=PLUGS.filter(p=>A.me.owner||!p.setup||cfg[p.k]).map(p=>{   // setup steps are the owner's job: nobody else sees them
    const needs=p.setup&&!(cfg[p.k]),on=!needs&&A.plugOn(p.k)&&(!p.google||gs.length);
    let body='',st=on?'On':'Off';
    if(p.google){
      if(!cfg.google){st=A.me.owner?'Needs setup':'Coming soon';body=!A.me.owner?'':`<div class="setup"><b>Set up with Moe</b> (about 15 minutes, one time):<ol><li>Google Cloud project "Nota"</li><li>Turn on Gmail, Calendar, Drive, People APIs</li><li>OAuth screen "Nota by MBWEBS", add testers</li><li>Web client, redirect: <span class="mono" style="font-size:11px">${esc(cfg.redirect||'')}</span></li><li>Client ID + secret into Supabase</li></ol></div>`}
      else body=(gs.map(g=>`<div class="li"><span>${esc(g.email)}</span><span class="s">${g.ok?'connected':'reconnect'}</span><button type="button" class="x" data-gx="${esc(g.email)}">Remove</button></div>`).join('')||'<p style="margin:0;color:var(--mut);font-size:13px">Not connected yet.</p>')+`<div class="bt"><button type="button" class="btn sm" data-gc>${gs.length?'Connect another account':'Connect Google'}</button></div>`;
    }else if(needs){st='Needs setup';body=`<div class="setup"><b>Set up with Moe:</b><ol>${p.setup.map(s=>`<li>${esc(s)}</li>`).join('')}</ol></div>`}
    else if(p.team)body=`<div class="bt"><select id="pl-team" style="width:auto">${A.me.team?'':'<option value="" selected>Pick a team</option>'}${[['nyj','Jets'],['kc','Chiefs'],['nyg','Giants'],['buf','Bills'],['phi','Eagles'],['dal','Cowboys'],['ne','Patriots']].map(t=>`<option value="${t[0]}" ${A.me.team===t[0]?'selected':''}>${t[1]}</option>`).join('')}</select></div>`;
    const sw=p.google||needs?'':`<label class="sw"><input type="checkbox" data-k="${p.k}" ${A.plugOn(p.k)?'checked':''}><span></span></label>`;
    return `<div class="plug${on?' on':''}"><h3>${esc(p.n)}${sw}</h3><span class="st${needs||st==='Needs setup'?' need':''}">${st}</span><p>${esc(p.d)}</p>${body}</div>`}).join('');
  // PIN login card (first): set your own PIN; Moe can set anyone's
  try{const ps=await A.backend('pin_status');
    const rows=ps.people.map(p=>`<div class="li" data-pe="${esc(p.email)}"><span>${esc(p.email===A.me.email?'You':p.email)}</span><span class="s">${p.has?'PIN set':'no PIN'}</span><input type="password" inputmode="numeric" maxlength="4" pattern="[0-9]*" autocomplete="new-password" placeholder="4 numbers" style="width:110px;padding:6px 8px"><button type="button" class="btn sm" data-pin-save>${p.has?'Change':'Set'}</button>${p.has?'<button type="button" class="x" data-pin-clear>Remove</button>':''}</div>`).join('');
    $('pl').insertAdjacentHTML('afterbegin',`<div class="plug on"><h3>PIN login</h3><span class="st">${ps.people.filter(p=>p.has).length} set</span><p>Log into Nota with 4 numbers instead of email + password. 5 wrong tries locks it for 15 minutes.${ps.owner?' You can set everyone\'s.':''}</p>${rows}</div>`)}catch(e){}
  // Owner only: open or lock Nota for Doni, and see it the way Doni does
  if(A.me.owner)try{const on=(((await sb.from('settings').select('value').eq('key','nota_open').maybeSingle()).data||{}).value||{}).on===true;
    $('pl').insertAdjacentHTML('afterbegin',`<div class="plug${on?' on':''}"><h3>Doni's access</h3><span class="st">${on?'Open':'Locked'}</span><p>${on?'Doni can log in and use Nota.':'Only you can get into Nota. Doni sees "still being built."'}</p><div class="bt"><a class="btn sm" href="?as=doni#desk">See it as Doni</a><button type="button" class="btn alt sm" data-open="${on?0:1}">${on?'Lock it':'Open it to Doni'}</button></div></div>`)}catch(e){}
  // Credits card: everyone sees their own; Moe sees everyone + Upgrade requests and can add credits
  try{const c=await A.backend('credits');A.setCredits&&A.setCredits(c);
    const me=`<div class="li"><span>You</span><span class="s">${c.left.toLocaleString()} of ${Number(c.granted).toLocaleString()} left</span><button type="button" class="btn sm" data-up>Upgrade</button></div>`;
    const asks=(c.asks||[]).map(x=>`<div class="li" data-ask="${esc(x.id)}" data-ae="${esc(x.who)}" data-ac="${x.credits}"><span><b>${esc(x.who)}</b> wants $${x.usd}</span><span class="s">${A.when(x.at)}</span><button type="button" class="btn sm" data-ask-add>Paid: add ${x.credits.toLocaleString()}</button></div>`).join('');
    const ppl=(c.people||[]).map(x=>`<div class="li" data-ce="${esc(x.email)}"><span>${esc(x.email===A.me.email?'You':x.email)}</span><span class="s">${x.left.toLocaleString()} left</span><input type="number" min="1" step="100" placeholder="credits" style="width:100px;padding:6px 8px"><button type="button" class="btn sm" data-cr-add>Add</button></div>`).join('');
    $('pl').insertAdjacentHTML('afterbegin',`<div class="plug on"><h3>Credits</h3><span class="st">${c.left.toLocaleString()} left</span><p>1 credit = 1 cent of AI. At 0, Talk stops (everything else keeps working). Top-ups: $5 = 500, $10 = 1,000, $20 = 2,000.</p>${c.owner?(asks?`<p style="margin:10px 0 4px;font-weight:700;color:var(--lime)">Upgrade requests</p>${asks}`:'')+`<p style="margin:10px 0 4px;font-weight:700">Everyone</p>${ppl}`:me}</div>`)}catch(e){}
  $('pl').addEventListener('click',async e=>{
    if(e.target.closest('[data-up]')){A.upgrade();return}
    const op=e.target.closest('[data-open]');
    if(op){const on=op.dataset.open==='1';if(!await A.confirm(on?'Open Nota to Doni? He can log in right away.':'Lock Nota? Doni can\'t get in until you open it again.',on?'Open it':'Lock it'))return;
      const {error}=await sb.from('settings').upsert({key:'nota_open',value:{on}});A.toast(error?error.message:on?'Nota is open to Doni':'Nota is locked');A.render.plugs(el);return}
    const ar=e.target.closest('[data-ask-add]')&&e.target.closest('[data-ask]');
    if(ar){if(!await A.confirm(`Add ${(+ar.dataset.ac).toLocaleString()} credits for ${ar.dataset.ae}? (Only after the Square invoice is paid.)`,'Add them'))return;
      try{await A.backend('credits_add',{email:ar.dataset.ae,credits:+ar.dataset.ac,ask:ar.dataset.ask,note:'Upgrade paid'});A.toast('Credits added');A.render.plugs(el)}catch(err){A.toast(err.message)}return}
    const cr=e.target.closest('[data-cr-add]')&&e.target.closest('[data-ce]');
    if(cr){const n=Math.round(+cr.querySelector('input').value);if(!(n>0)){A.toast('Type how many credits.');return}
      if(!await A.confirm(`Add ${n.toLocaleString()} credits for ${cr.dataset.ce}?`,'Add them'))return;
      try{await A.backend('credits_add',{email:cr.dataset.ce,credits:n,note:'Added by Moe'});A.toast('Credits added');A.render.plugs(el)}catch(err){A.toast(err.message)}}});
  $('pl').addEventListener('click',async e=>{const row=e.target.closest('[data-pe]');if(!row)return;const email=row.dataset.pe;
    if(e.target.closest('[data-pin-save]')){const pin=row.querySelector('input').value.trim();if(!/^\d{4}$/.test(pin)){A.toast('A PIN is 4 numbers.');return}
      try{await A.backend('pin_set',{email,pin});A.toast('PIN saved');A.render.plugs(el)}catch(err){A.toast(err.message)}}
    if(e.target.closest('[data-pin-clear]')){if(!await A.confirm(`Remove the PIN for ${email===A.me.email?'you':email}?`))return;
      try{await A.backend('pin_set',{email,clear:true});A.toast('PIN removed');A.render.plugs(el)}catch(err){A.toast(err.message)}}});
  $('pl').onchange=async e=>{if(e.target.dataset.k){A.prefs.plugs={...(A.prefs.plugs||{}),[e.target.dataset.k]:e.target.checked};await A.savePrefs();A.click();A.render.plugs(el)}
    if(e.target.id==='pl-team'){A.prefs.team=A.me.team=e.target.value;await A.savePrefs();A.toast('Team saved')}};
  $('pl').onclick=async e=>{if(e.target.closest('[data-gc]'))A.googleConnect();const x=e.target.closest('[data-gx]');if(x){if(!x.dataset.arm){x.dataset.arm=1;x.textContent='Sure?';return}await A.backend('google_disconnect',{email:x.dataset.gx});A.render.plugs(el)}};
};
})();

/* ================= Requests: code changes Nota proposes. The owner can Accept anything; other admins can Accept their own (the nota robot decides: r.can). ================= */
(()=>{
const A=window.NA,{$,esc}=A;
const ST={open:['Waiting','lime'],merged:['Live',''],closed:['Rejected','red'],undone:['Undone','']};
A.render.requests=async el=>{
  el.innerHTML=`<div class="ph"><div><h1>Requests</h1><p>Ask Nota to change the site, like <b>"take away the picture on the writers page."</b> It writes the change here. ${A.me.owner?'Yours wait for you. Doni can Accept his own, except the logins, admin and Nota itself.':'Look at the preview, then click <b>Accept</b> to put it live. A few files (logins, admin, Nota itself) still need Moe.'}</p></div><div class="tools"><button type="button" class="btn" id="rq-ask">Ask for a change</button></div></div><div id="rq-l"><div class="ai-sh">Loading</div></div>`;
  $('rq-ask').onclick=()=>{A.go('talk',true);NOTA.newChat();$('ai-q').value='Change the site: ';$('ai-q').focus()};
  let d;try{d=await A.backend('code_requests')}catch(e){$('rq-l').innerHTML=`<p class="empty">${esc(e.message)}</p>`;return}
  const setup=d.ready||!A.me.owner?'':`<div class="setup" style="margin-bottom:18px"><b>Set up with Moe</b> (5 minutes, one time) so Nota can send requests:<ol><li>GitHub → Settings → Developer settings → Fine-grained tokens → Generate</li><li>Only the Community-Corner repo. Permissions: Contents + Pull requests = Read and write</li><li>Add it in Supabase → Edge Functions → Secrets as <span class="mono">GITHUB_TOKEN</span></li></ol>Until then Nota can still read the code and show the change in chat.</div>`;
  const L=(d.list||[]).filter(r=>A.me.owner||r.status!=='closed'||r.who===A.me.email&&!A.preview);paintCount(L);
  $('rq-l').innerHTML=setup+(L.map(r=>`<div class="row rq" data-id="${r.id}"><span class="rq-num">#${r.id}</span><div class="main"><b>${esc(r.title)}</b><span>${[r.who===A.me.email?'You':r.who.split('@')[0],A.when(r.created_at),r.files.map(f=>f.path).join(', ')].map(esc).join(' · ')}</span></div><span class="tag ${ST[r.status][1]}">${ST[r.status][0]}</span><button type="button" class="btn sm${r.status==='open'?'':' alt'}">${r.status==='open'?'Review →':'Open'}</button></div>`).join('')||'<p class="empty">No requests yet.</p>');
  $('rq-l').onclick=e=>{const r=e.target.closest('[data-id]');if(r)openReq(+r.dataset.id,d.owner,el)};
};
function paintCount(L){const n=L.filter(r=>r.status==='open').length;const b=$('rq-n');if(b){b.hidden=!n;b.textContent=n}}
async function openReq(id,owner,el){
  const s=document.createElement('div');s.className='ed';
  s.innerHTML=`<div class="ed-in" style="width:min(1100px,100%)"><div class="ed-top"><b style="font:400 24px var(--display)">Request #${id}</b><span class="sp"></span><button type="button" class="btn alt sm" data-a="x">Close</button></div><div class="ed-body"><div class="ai-sh">Loading the change</div></div></div>`;
  document.body.append(s);const close=()=>s.remove();s.onclick=e=>{if(e.target===s||e.target.closest('[data-a="x"]'))close()};
  let r;try{r=await A.backend('code_diff',{id})}catch(e){s.querySelector('.ed-body').innerHTML=`<p class="empty">${esc(e.message)}</p>`;return}
  const lines=p=>String(p).split('\n').map(l=>`<div class="${l.startsWith('@@')?'h':l[0]==='+'?'a':l[0]==='-'?'d':''}">${esc(l)}</div>`).join('');
  const can=A.preview?{}:r.can||{accept:owner,reject:owner,undo:owner};
  const wait=(r.locked||[]).length&&r.who===A.me.email?`Moe has to Accept this one, because it changes ${esc(r.locked.slice(0,3).join(', '))}.`:'Waiting for Moe to accept.';
  const act=r.status==='open'?(can.accept?'<button type="button" class="btn btn-xl" data-do="accept">Accept: put it live</button>':`<span style="color:var(--mut)">${wait}</span>`)+(can.reject?`<button type="button" class="btn alt" data-do="reject">${owner?'Reject':'Never mind'}</button>`:'')
    :r.status==='merged'?(can.undo?'<button type="button" class="btn alt" data-do="undo">Undo (put the old version back)</button>':''):'';
  s.querySelector('.ed-body').innerHTML=`<div style="font:400 30px/1.1 var(--display)">${esc(r.title)}</div>
    <div style="color:var(--mut);font-size:14px">${esc(r.why)}</div>
    <div class="mono" style="font-size:12px;color:var(--dim)">Asked by ${esc(r.who)} · ${esc(A.when(r.created_at))} · <a href="${esc(r.url)}" target="_blank" rel="noopener" style="color:var(--mut)">GitHub #${r.pr}</a></div>
    ${r.status==='open'&&r.branch?`<div class="pv" id="pv"><div class="pv-bar"><b>Preview</b><span class="seg" data-pv="ab"><button type="button" data-v="after" class="on">After</button><button type="button" data-v="before">Before</button></span><span class="seg" data-pv="w"><button type="button" data-w="100%" class="on">Desktop</button><button type="button" data-w="390px">Phone</button></span><select id="pv-page" style="width:auto"></select><span class="sp"></span><span class="pv-note">Locked preview: it can't log in or save anything.</span></div><div class="pv-frame"><div class="ai-sh">Building the preview</div></div></div>`:''}
    ${r.diff.map(f=>`<div class="diff"><div class="fh">${esc(f.path)} <span style="color:var(--lime)">+${f.add}</span> <span style="color:var(--red)">−${f.del}</span></div>${lines(f.patch)}</div>`).join('')}
    ${r.checks?`<div class="chk"><b>Self-check</b>${(r.checks.warn||[]).map(x=>`<p class="w">${esc(x)}</p>`).join('')}${(r.checks.good||[]).map(x=>`<p>${esc(x)}</p>`).join('')}</div>`:''}
    <div class="rq-act">${act}</div>`;
  if(s.querySelector('#pv'))preview(s,r);
  s.querySelector('.rq-act').onclick=async e=>{const b=e.target.closest('[data-do]');if(!b)return;const k=b.dataset.do;
    if(k!=='accept'&&!b.dataset.arm){b.dataset.arm=1;b.textContent='Sure? Click again';return}
    s.querySelectorAll('[data-do]').forEach(x=>x.disabled=true);b.textContent='Working…';
    try{await A.backend('code_'+k,{id});close();
      if(k==='accept'){A.toast('Accepted. Live on the site in about a minute.');NOTA.confetti&&NOTA.confetti(['#C6F432','#F5F7FA'])}else A.toast(k==='undo'?'Undone. Old version back in about a minute.':'Rejected.');
      A.render.requests(el)}catch(err){A.toast(err.message);s.querySelectorAll('[data-do]').forEach(x=>x.disabled=false);b.textContent='Try again'}};
}
/* Preview: the changed page from Nota's branch on GitHub, shown in a sandboxed frame (no login, no saving).
   HTML changes show that page; CSS/JS changes show the folder's index page with the new file swapped in. */
const RAW='https://raw.githubusercontent.com/moesjerky/Community-Corner/';
const SITE='https://community-corner.org/';
async function preview(s,r){
  const box=s.querySelector('.pv-frame'),sel=s.querySelector('#pv-page');
  const files=r.diff.filter(f=>f.status!=='removed');
  const pages=[...new Set([...files.filter(f=>/\.html?$/.test(f.path)).map(f=>f.path),...files.filter(f=>/\.(css|js)$/.test(f.path)).map(f=>(f.path.includes('/')?f.path.replace(/\/[^/]+$/,'/'):'')+'index.html')])];
  if(!pages.length){box.innerHTML='<p class="empty" style="padding:16px">This change has no page to preview (no HTML, CSS or JS). Check the lines below.</p>';return}
  sel.innerHTML=pages.map(p=>`<option>${esc(p)}</option>`).join('');sel.hidden=pages.length<2;
  const get=async u=>{const x=await fetch(u,{cache:'no-store'});if(!x.ok)throw new Error('Could not load '+u.split('/').pop());return x.text()};
  let view='after',width='100%';
  async function draw(){
    const page=sel.value,dir=page.includes('/')?page.replace(/[^/]+$/,''):'';
    box.innerHTML='<div class="ai-sh">Building the preview</div>';
    try{
      if(view==='before'){box.innerHTML=`<iframe sandbox="allow-scripts" style="width:${width}" src="${SITE}${esc(page.replace(/index\.html$/,''))}"></iframe>`;return}
      let html=await get(RAW+r.branch+'/'+page);
      for(const f of files.filter(f=>/\.(css|js)$/.test(f.path))){   // swap in the changed CSS/JS from the branch
        const name=f.path.split('/').pop().replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const code=await get(RAW+r.branch+'/'+f.path);
        if(f.path.endsWith('.css'))html=html.replace(new RegExp(`<link[^>]+href="[^"]*${name}(\\?[^"]*)?"[^>]*>`),()=>`<style>${code}</style>`);
        else html=html.replace(new RegExp(`<script([^>]*)src="[^"]*${name}(\\?[^"]*)?"([^>]*)></script>`),()=>`<script>${code.replace(/<\/script/gi,'<\\/script')}</script>`);
      }
      for(const f of files.filter(f=>/\.(png|jpe?g|webp|gif|svg)$/i.test(f.path)))
        html=html.replace(/(\ssrc=")([^"]+)(")/g,(m,a,u,z)=>{try{return new URL(u,SITE+page).pathname.slice(1)===f.path?a+RAW+r.branch+'/'+f.path+z:m}catch(e){return m}});
      html=html.replace(/<head([^>]*)>/i,`<head$1><base href="${SITE}${dir}">`);
      const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts');f.style.width=width;f.srcdoc=html;box.innerHTML='';box.append(f);
    }catch(e){box.innerHTML=`<p class="empty" style="padding:16px">${esc(e.message)}</p>`}
  }
  s.querySelector('[data-pv="ab"]').onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;view=b.dataset.v;b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));draw()};
  s.querySelector('[data-pv="w"]').onclick=e=>{const b=e.target.closest('[data-w]');if(!b)return;width=b.dataset.w;b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));const fr=box.querySelector('iframe');if(fr)fr.style.width=width};
  sel.onchange=draw;draw();
}
addEventListener('nota-ready',async()=>{try{const d=await A.backend('code_requests');paintCount(d.list||[])}catch(e){}});
})();
