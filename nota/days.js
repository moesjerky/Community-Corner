/* NOTA v2: Days, the calendar. Month + week views, drag to move, type it in plain words.
   Shows: your Nota events + tasks, Google Calendar (once connected), paper dates (column deadline, issue Fridays),
   Shabbos/Yom Tov (Hebcal, Monsey) and your team's games (ESPN). It shows things; it doesn't plan your day. */
(()=>{
const A=window.NA,{$,esc,sb}=A;
let VIEW=localStorage.getItem('nota-days-view')||'month',CUR=new Date(),EV=[],HC=[];
const H0=7,H1=24,PX=46;   // week view: 7am to midnight, 46px an hour
const sod=d=>{const x=new Date(d);x.setHours(0,0,0,0);return x};
const addD=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};

/* paper dates: the column deadline for the next issue + issue Fridays */
A.paperDates=async(t0,t1)=>{
  const out=[];
  const [due,iss]=await Promise.all([sb.from('settings').select('value').eq('key','writers_due').maybeSingle(),sb.from('issues').select('num,date,title').eq('published',true).order('num',{ascending:false}).limit(60)]);
  const v=(due.data||{}).value||{};if(v.due)out.push({start:v.due,title:`Columns due for #${v.issue}`,tag:'paper',cls:'paper'});
  const L=iss.data||[];L.forEach(i=>{if(i.date)out.push({start:i.date+'T12:00:00',title:`Issue #${i.num}${i.title?': '+i.title.replace(/^Parshas\s+/,''):''}`,tag:'paper',cls:'paper',allDay:true})});
  // upcoming issues: one every Friday after the newest
  if(L[0]&&L[0].date){let d=new Date(L[0].date+'T12:00:00'),n=L[0].num;for(let k=0;k<10;k++){d=addD(d,7);n++;out.push({start:A.day(d)+'T12:00:00',title:`Issue #${n} comes out`,tag:'paper',cls:'paper',allDay:true})}}
  return out.filter(e=>new Date(e.start)>=t0&&new Date(e.start)<t1);
};
async function games(t0,t1){
  if(!A.plugOn('nfl'))return [];
  const teams=A.me.team?[A.me.team]:[];
  const all=[];await Promise.all(teams.map(async t=>{try{const r=await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${t}/schedule`).then(r=>r.json());
    (r.events||[]).forEach(e=>{const d=new Date(e.date);if(d>=t0&&d<t1)all.push({start:e.date,end:new Date(d.getTime()+3.25*3600e3).toISOString(),title:e.shortName,tag:'game',cls:'game'})})}catch(e){}}));
  const seen=new Set();return all.filter(e=>!seen.has(e.title+e.start)&&seen.add(e.title+e.start));
}
async function holy(t0,t1){
  if(!A.plugOn('zmanim'))return [];
  try{HC=await A.hebcal(A.day(t0),A.day(addD(t1,-1)))}catch(e){HC=[]}
  return HC.filter(i=>['candles','havdalah','holiday','parashat','roshchodesh'].includes(i.category)).map(i=>({start:i.date.length>10?i.date:i.date+'T12:00:00',title:i.category==='candles'?'Candles '+A.time(i.date):i.category==='havdalah'?'Havdalah '+A.time(i.date):i.title,tag:'shabbos',cls:'shabbos',allDay:i.date.length<=10,yt:i.yomtov}));
}
/* is this moment Shabbos or Yom Tov? (between candles and havdalah, or a yom tov day) */
async function isHoly(d){
  let L;try{L=await A.hebcal(A.day(addD(new Date(d),-3)),A.day(addD(new Date(d),3)))}catch(e){return new Date(d).getDay()===6}   // looks up the days around d, not just what's on screen
  const t=new Date(d).getTime(),at=k=>L.filter(i=>i.category===k).map(i=>new Date(i.date).getTime()),h=at('havdalah');
  for(const s of at('candles')){const e=h.find(x=>x>s);if(e&&t>=s&&t<=e)return true}
  return L.some(i=>i.yomtov&&i.date.slice(0,10)===A.day(d));
}

async function load(t0,t1){
  const [mine,g,p,gm,hl]=await Promise.all([
    sb.from('nota_items').select('*').in('kind',['event','task']).gte('due',t0.toISOString()).lt('due',t1.toISOString()).then(r=>r.data||[]),
    A.googleEvents(t0,t1).catch(()=>[]),A.paperDates(t0,t1).catch(()=>[]),games(t0,t1),holy(t0,t1)]);
  EV=[...mine.map(x=>({id:'n'+x.id,item:x,start:x.due,end:x.ends,title:x.title,cls:x.kind==='task'?'task':'',allDay:!!x.data.allDay,drag:true,done:x.done})),
      ...g.map(e=>({id:'g'+e.id,g:e,start:e.start,end:e.end,title:e.title,cls:'google',allDay:e.allDay,drag:!e.readOnly})),
      ...p,...gm,...hl].sort((a,b)=>new Date(a.start)-new Date(b.start));
}

A.render.days=async el=>{
  el.innerHTML=`<div class="ph"><div><h1>Days</h1><p>Type it in plain words: <b>"math test next thursday 9am"</b>. Drag things to move them.</p></div><div class="tools"><div class="seg" id="dv"><button type="button" data-v="week">Week</button><button type="button" data-v="month">Month</button></div></div></div>
   <form class="addbar" id="dy-add"><input id="dy-q" placeholder="Add to your calendar… (Enter saves)" autocomplete="off"><button class="btn">Add</button></form>
   <div class="cal-top"><h2 id="dy-h"></h2><button type="button" class="btn alt sm" data-n="-1">←</button><button type="button" class="btn alt sm" data-n="0">Today</button><button type="button" class="btn alt sm" data-n="1">→</button></div>
   <div id="dy-c"><div class="ai-sh">Loading</div></div>
   <div class="legend"><span><i style="background:#C6F432"></i>Yours</span><span><i style="background:#7DD3FC"></i>Google</span><span><i style="background:#F6E58D"></i>Paper</span><span><i style="background:#8AB4FF"></i>Shabbos + Yom Tov</span><span><i style="background:#FF8A3D"></i>Football</span><span><i style="border:1px dashed #8A93A3"></i>Tasks</span></div>`;
  el.querySelectorAll('#dv button').forEach(b=>b.classList.toggle('on',b.dataset.v===VIEW));
  $('dv').onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;VIEW=b.dataset.v;localStorage.setItem('nota-days-view',VIEW);A.render.days(el)};
  el.querySelector('.cal-top').onclick=e=>{const b=e.target.closest('[data-n]');if(!b)return;const n=+b.dataset.n;
    if(!n)CUR=new Date();else if(VIEW==='month')CUR=new Date(CUR.getFullYear(),CUR.getMonth()+n,1);else CUR=addD(CUR,7*n);draw()};
  $('dy-add').onsubmit=async e=>{e.preventDefault();const v=$('dy-q').value.trim();if(!v)return;const p=A.parseWhen(v);
    if(!p.due){A.toast('Add a day, like "friday" or "12/28". Or ask Nota in Talk.');return}
    if(await isHoly(p.due)&&!(await A.confirm('That lands on Shabbos or Yom Tov. Add it anyway?','Add it')))return;
    await A.add({kind:'event',title:p.title,due:p.due.toISOString(),ends:new Date(p.due.getTime()+3600e3).toISOString(),data:{allDay:!p.timed}});$('dy-q').value='';A.click();CUR=p.due;draw()};
  draw();
};

async function draw(){
  const c=$('dy-c');if(!c)return;
  let t0,t1;
  if(VIEW==='month'){const f=new Date(CUR.getFullYear(),CUR.getMonth(),1);t0=addD(f,-f.getDay());t1=addD(t0,42);$('dy-h').textContent=f.toLocaleDateString('en-US',{month:'long',year:'numeric'})}
  else{t0=sod(addD(CUR,-CUR.getDay()));t1=addD(t0,7);$('dy-h').textContent=`${t0.toLocaleDateString('en-US',{month:'short',day:'numeric'})} – ${addD(t1,-1).toLocaleDateString('en-US',{month:'short',day:'numeric'})}`}
  await load(t0,t1);
  VIEW==='month'?month(c,t0):week(c,t0);
}
const evBtn=e=>`<button type="button" class="ev ${e.cls||''}${e.drag?'':' ro'}" ${e.drag?`draggable="true" data-id="${e.id}"`:''} data-k="${esc(e.id||'')}" title="${esc(e.title)}" style="${e.done?'text-decoration:line-through;opacity:.5':''}">${!e.allDay&&new Date(e.start).getHours()?`<span class="mono" style="font-size:10.5px;color:var(--mut)">${A.time(e.start)}</span> `:''}${esc(e.title)}</button>`;

function month(c,t0){
  const today=A.day(new Date()),m=CUR.getMonth();
  let h=['Sun','Mon','Tue','Wed','Thu','Fri','Shabbos'].map(d=>`<div class="dh">${d}</div>`).join('');
  for(let i=0;i<42;i++){const d=addD(t0,i),k=A.day(d),evs=EV.filter(e=>A.day(e.start)===k);
    h+=`<div class="d${d.getMonth()!==m?' out':''}${k===today?' today':''}${d.getDay()===6?' sat':''}" data-day="${k}"><span class="n">${d.getDate()}</span>${evs.slice(0,5).map(evBtn).join('')}${evs.length>5?`<div class="mono" style="font-size:11px;color:var(--mut);margin-top:3px">+${evs.length-5} more</div>`:''}</div>`}
  c.innerHTML=`<div class="month">${h}</div>`;
  wire(c,(cell)=>({day:cell.dataset.day}));
}
function week(c,t0){
  const today=A.day(new Date());
  const days=[...Array(7)].map((_,i)=>addD(t0,i));
  let h=`<div class="wh"></div>${days.map(d=>`<div class="wh${A.day(d)===today?' today':''}">${d.getDay()===6?'Shabbos':d.toLocaleDateString('en-US',{weekday:'short'})}<b>${d.getDate()}</b></div>`).join('')}`;
  h+=`<div class="ad"><div>all day</div>${days.map(d=>`<div data-day="${A.day(d)}">${EV.filter(e=>A.day(e.start)===A.day(d)&&(e.allDay||!e.end&&!new Date(e.start).getHours())).map(evBtn).join('')}</div>`).join('')}</div>`;
  h+=`<div class="hrs"><div>${[...Array(H1-H0)].map((_,i)=>`<div class="hl" style="height:${PX}px">${((H0+i)%12)||12}${H0+i<12?'am':'pm'}</div>`).join('')}</div>`;
  days.forEach(d=>{const k=A.day(d);
    const tev=EV.filter(e=>A.day(e.start)===k&&!e.allDay&&(e.end||new Date(e.start).getHours()));
    h+=`<div class="col" data-day="${k}">${tev.map(e=>{const s=new Date(e.start),en=e.end?new Date(e.end):new Date(s.getTime()+3600e3);
      const top=Math.max(0,(s.getHours()+s.getMinutes()/60-H0)*PX),ht=Math.max(22,(en-s)/3600e3*PX-2);
      return `<div class="tev ${e.cls||''}" ${e.drag?`draggable="true" data-id="${e.id}"`:''} data-k="${esc(e.id||'')}" style="top:${top}px;height:${ht}px;border-left-color:${{google:'#7DD3FC',paper:'#F6E58D',shabbos:'#8AB4FF',game:'#FF8A3D',task:'#C9D0DA'}[e.cls]||'#C6F432'}">${esc(e.title)}<small>${A.time(s)}</small></div>`}).join('')}${k===today?`<div class="now" style="top:${(new Date().getHours()+new Date().getMinutes()/60-H0)*PX}px"></div>`:''}</div>`});
  h+='</div>';
  c.innerHTML=`<div class="week">${h}</div>`;
  const hrs=c.querySelector('.hrs');hrs.scrollTop=0;
  wire(c,(cell,ev)=>{if(!cell.classList.contains('col'))return {day:cell.dataset.day,allDay:true};
    const y=ev.clientY-cell.getBoundingClientRect().top;const mins=Math.round((y/PX*60)/15)*15;return {day:cell.dataset.day,mins:H0*60+mins}});
}

/* drag to move + click to open */
function wire(c,where){
  let drag=null;
  c.addEventListener('dragstart',e=>{const t=e.target.closest('[data-id]');if(!t)return;drag=EV.find(x=>x.id===t.dataset.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',t.dataset.id)});
  c.addEventListener('dragover',e=>{const cell=e.target.closest('[data-day]');if(!cell||!drag)return;e.preventDefault();c.querySelectorAll('.over').forEach(x=>x!==cell&&x.classList.remove('over'));cell.classList.add('over')});
  c.addEventListener('dragleave',e=>{const cell=e.target.closest('[data-day]');if(cell&&!cell.contains(e.relatedTarget))cell.classList.remove('over')});
  c.addEventListener('drop',async e=>{const cell=e.target.closest('[data-day]');if(!cell||!drag)return;e.preventDefault();cell.classList.remove('over');
    const w=where(cell,e),old=new Date(drag.start),dur=drag.end?new Date(drag.end)-old:3600e3;
    const [y,mo,d]=w.day.split('-').map(Number);const ns=new Date(y,mo-1,d,old.getHours(),old.getMinutes());
    if(w.mins!=null)ns.setHours(Math.floor(w.mins/60),w.mins%60,0,0);
    if(await isHoly(ns)&&!(await A.confirm('That lands on Shabbos or Yom Tov. Move it anyway?','Move it'))){drag=null;return}
    const ne=new Date(ns.getTime()+dur);
    try{if(drag.item)await A.upd(drag.item.id,{due:ns.toISOString(),ends:drag.item.ends?ne.toISOString():null,data:{...drag.item.data,allDay:w.allDay?true:drag.item.data.allDay&&w.mins==null}});
      else if(drag.g)await A.backend('cal_move',{id:drag.g.id,calendar:drag.g.calendar,account:drag.g.account,start:ns.toISOString(),end:ne.toISOString()});
      A.click();}catch(err){A.toast('Could not move: '+err.message)}
    drag=null;draw()});
  c.addEventListener('click',e=>{const t=e.target.closest('[data-k]');
    if(t){const ev=EV.find(x=>x.id===t.dataset.k)||EV.find(x=>(x.id||'')===t.dataset.k);if(ev&&ev.item)return openEv(ev.item);if(ev&&ev.g)return gInfo(ev.g);return}
    const cell=e.target.closest('[data-day]');if(cell&&(e.target===cell||e.target.classList.contains('n'))){const w=where(cell,e);const [y,mo,d]=w.day.split('-').map(Number);const s=new Date(y,mo-1,d,w.mins!=null?Math.floor(w.mins/60):9,w.mins!=null?w.mins%60:0);openEv(null,s)}});
}
async function openEv(x,start){
  const isTask=x&&x.kind==='task';
  const v=await A.editor({title:isTask?'Task':x?'Event':'New event',del:!!x,fields:[{k:'title',type:'title',label:'What'},{k:'due',type:'datetime-local',label:'Starts'},...(isTask?[]:[{k:'ends',type:'datetime-local',label:'Ends'}]),{k:'allDay',type:'check',label:'All day'},{k:'shared',type:'check',label:'Paper event (other admins see it)'},{k:'body',type:'area',label:'Notes'}],
    values:x?{...x,due:A.dt(x.due),ends:A.dt(x.ends),allDay:x.data.allDay}:{due:A.dt(start),ends:A.dt(new Date(start.getTime()+3600e3))}});
  if(!v)return;if(v.__delete){await A.del(x.id);draw();return}
  const due=v.due?new Date(v.due):null;if(due&&await isHoly(due)&&!(await A.confirm('That lands on Shabbos or Yom Tov. Save it anyway?','Save it')))return;
  const row={title:v.title||'Event',due:due?due.toISOString():null,ends:v.ends?new Date(v.ends).toISOString():null,shared:v.shared,body:v.body,data:{...(x?x.data:{}),allDay:v.allDay}};
  x?await A.upd(x.id,row):await A.add({kind:'event',...row});draw();
}
function gInfo(g){const s=document.createElement('div');s.className='ed';
  s.innerHTML=`<div class="ed-in"><div class="ed-top"><b style="font:400 22px var(--display)">${esc(g.title)}</b><span class="sp"></span>${g.link?`<a class="btn alt sm" href="${esc(g.link)}" target="_blank" rel="noopener">Open in Google</a>`:''}<button type="button" class="btn alt sm" data-a="x">Close</button></div><div class="ed-body"><div>${esc(A.when(g.start))}${g.end&&!g.allDay?' – '+esc(A.time(g.end)):''}</div>${g.where?`<div style="color:var(--mut)">${esc(g.where)}</div>`:''}${g.notes?`<div style="white-space:pre-wrap">${esc(g.notes)}</div>`:''}<div class="mono" style="font-size:11px;color:var(--dim)">${esc(g.account||'')} · Google Calendar</div></div></div>`;
  document.body.append(s);s.onclick=e=>{if(e.target===s||e.target.closest('[data-a="x"]'))s.remove()}}
})();
