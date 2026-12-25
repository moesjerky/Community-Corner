/* NOTA v2 by MBWEBS: Stats tab. Giant scoreboard numbers for community-corner.org.
   Reads the site's own visit log (visits_real: at, event, path, ref, vid, mobile; robots already taken out). No AI, no cost. */
(()=>{
const A=window.NA,{$,esc,sb}=A;
const DAY=864e5;
const PAGE={home:'Home',past:'Past issues',fun:'Fun Stuff',sponsors:'Sponsors',contact:'Contact',subscribe:'Subscribe',about:'About',advertise:'Advertise',submit:'Send it in',zmanim:'Shabbos Times',search:'Search',writers:'Writers',columns:'Columns',popup:'Sign-up box',other:'Other'};
const nice=p=>/^\d+$/.test(p)?'Issue #'+p:(PAGE[p]||String(p||'Home').replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()));
const refName=r=>!r?'Typed it or an app':/^qr$/i.test(r)?'QR code on paper':/^email$/i.test(r)?'The Friday email':/whatsapp|wa\.me/i.test(r)?'WhatsApp':/google/i.test(r)?'Google':/bing|duckduckgo|yahoo/i.test(r)?'Other search engines':/mail|outlook/i.test(r)?'Email app':r;
async function rows(fromMs){   // all visit rows since a time (1,000 at a time)
  const out=[],from=new Date(fromMs).toISOString();
  for(let k=0;k<60;k++){const {data,error}=await sb.from('visits_real').select('at,event,path,ref,vid,mobile').gte('at',from).order('at').range(k*1000,k*1000+999);if(error)throw error;out.push(...(data||[]));if((data||[]).length<1000)break}
  return out.map(v=>({...v,t:new Date(v.at).getTime()}));
}
const uniq=a=>new Set(a.map(v=>v.vid).filter(Boolean)).size;
const pct=(a,b)=>b?Math.round(100*(a-b)/b):null;
const delta=(a,b)=>{const p=pct(a,b);return p===null?'':`<em class="${p>=0?'up':'dn'}">${p>=0?'▲':'▼'} ${Math.abs(p)}%</em>`};
let timer=null,RANGE=7,run=0,FIRST=0;
A.render.stats=async el=>{
  el.innerHTML=`<div class="ph"><div><h1>Stats</h1><p>community-corner.org, live. Updates every minute. Robots that crawl the site don't count.</p></div>
    <div class="tools"><span class="seg" id="st-r">${[7,30,90].map(n=>`<button type="button" data-n="${n}" class="${n===RANGE?'on':''}">${n} days</button>`).join('')}</span></div></div><div id="st-b"><div class="ai-sh">Counting visitors</div></div>`;
  $('st-r').onclick=e=>{const b=e.target.closest('[data-n]');if(!b)return;RANGE=+b.dataset.n;A.click();$('st-r').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));$('st-b').style.opacity=.45;paint()};
  clearInterval(timer);timer=setInterval(()=>{if(A.tab==='stats'&&!document.hidden)paint()},60e3);
  paint();
};
async function paint(){
  const me=++run,N=RANGE,now=Date.now(),t0=new Date();t0.setHours(0,0,0,0);const T0=t0.getTime();
  let R;try{R=await rows(now-(Math.max(2*N,30)+1)*DAY);if(!FIRST){const f=(await sb.from('visits_real').select('at').order('at').limit(1)).data;FIRST=f&&f[0]?new Date(f[0].at).getTime():now}}catch(e){if($('st-b')&&me===run){$('st-b').style.opacity='';$('st-b').innerHTML=/failed to fetch|load failed|networkerror/i.test(e.message)?`<p class="empty">The numbers didn't make it here. Either the wifi blinked, or a web filter on this computer or network is blocking them. It tries again every minute. You can also ask Nota in Talk, like "how many visitors this week?"</p>`:`<p class="empty">Couldn't load the numbers. ${esc(e.message)}</p>`}return}
  const between=(a,b)=>R.filter(v=>v.t>=a&&v.t<b),cnt=(k)=>sb.from('subscribers').select('email',{count:'exact',head:true}).gte('created_at',new Date(now-k*N*DAY).toISOString()).lt('created_at',new Date(now-(k-1)*N*DAY).toISOString());
  const [subsAll,subsNow,subsOld]=await Promise.all([sb.from('subscribers').select('email',{count:'exact',head:true}).eq('unsubscribed',false),cnt(1),cnt(2)]);
  const box=$('st-b');if(!box||me!==run)return;box.style.opacity='';
  const live=uniq(between(now-5*60e3,now+DAY)),today=between(T0,now+DAY),yest=between(T0-DAY,T0),wk=between(now-N*DAY,now+DAY),pw=between(now-2*N*DAY,now-N*DAY);
  const full=FIRST<=now-2*N*DAY,d2=(a,b)=>full?delta(a,b):'';   // the stretch before only counts if we were already counting then
  const ev=(L,e)=>L.filter(v=>v.event===e),span=N===7?'this week':`last ${N} days`,prev=N===7?'the week before':`the ${N} days before`;
  const people=(L,key)=>{const m=new Map();L.forEach(v=>{const k=key(v);(m.get(k)||m.set(k,new Set()).get(k)).add(v.vid)});return [...m].map(([k,s])=>[k,s.size]).sort((a,b)=>b[1]-a[1])};   // people, not clicks
  const firsts=[...wk.reduce((m,v)=>m.has(v.vid)?m:m.set(v.vid,v),new Map()).values()],phone=firsts.filter(v=>v.mobile).length;
  const bar=(list,lab)=>{const mx=Math.max(1,...list.map(x=>x[1]));return list.map(([k,n])=>`<div class="hb"><span title="${esc(lab(k))}">${esc(lab(k))}</span><i style="width:${Math.max(4,100*n/mx)}%"></i><b>${n}</b></div>`).join('')||'<p class="empty">Nothing yet.</p>'};
  const D=Math.max(30,N),days=[];for(let i=D-1;i>=0;i--){const a=new Date(t0);a.setDate(a.getDate()-i);const b=new Date(a);b.setDate(b.getDate()+1);days.push({d:a,n:uniq(between(a.getTime(),b.getTime()))})}
  const mx=Math.max(1,...days.map(d=>d.n));
  const chart=days.map(d=>`<div class="cb${d.d.getDay()===5?' fri':''}" title="${d.d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}: ${d.n} visitors"><i style="height:${Math.max(2,100*d.n/mx)}%"></i>${D>45?'':`<span>${d.d.getDate()}</span>`}</div>`).join('');
  const searched=people(ev(wk,'search').filter(v=>v.path),v=>v.path).slice(0,10);
  const small=[['pdf','PDF downloads'],['share','Shares'],['contact','Messages sent'],['spin','Wheel spins'],['pq','Parsha cards flipped']].map(([e,l])=>[ev(wk,e).length,l]).filter(([n,l])=>n||!/spins|flipped/.test(l));   // spins and cards only show once the site saves them
  small.push([uniq(ev(wk,'view').filter(v=>v.path==='zmanim')),'Shabbos Times visitors'],[uniq(ev(wk,'view').filter(v=>v.path==='fun')),'Fun Stuff visitors']);
  box.innerHTML=`
  <div class="board">
    <div class="sb live"><b>${live}</b><span><i class="dot"></i>on the site right now</span></div>
    <div class="sb"><b>${uniq(today)}</b><span>visitors today</span><small>${uniq(yest)} yesterday</small></div>
    <div class="sb"><b>${uniq(wk)}</b><span>visitors ${span} ${d2(uniq(wk),uniq(pw))}</span><small>${full?`${uniq(pw)} ${prev}`:`counting since ${new Date(FIRST).toLocaleDateString('en-US',{month:'short',day:'numeric'})}`}</small></div>
    <div class="sb"><b>${(subsAll.count||0).toLocaleString()}</b><span>subscribers</span><small>+${subsNow.count||0} ${span} ${delta(subsNow.count||0,subsOld.count||0)}</small></div>
    <div class="sb"><b>${ev(wk,'view').length.toLocaleString()}</b><span>page views ${span}</span></div>
    <div class="sb"><b>${ev(wk,'read').length.toLocaleString()}</b><span>issues opened</span><small>${span}</small></div>
    <div class="sb"><b>${firsts.length?Math.round(100*phone/firsts.length):0}%</b><span>on phones</span><small>${phone} of ${firsts.length} visitors</small></div>
    <div class="sb"><b>${ev(wk,'subscribe').filter(v=>!/already/.test(v.path||'')).length}</b><span>sign-ups from the site</span><small>${span}</small></div>
  </div>
  <div class="st-sec"><h3>Visitors, last ${D} days <small>Fridays in lime</small></h3><div class="chart${D>45?' tight':''}">${chart}</div></div>
  <div class="st-two">
    <div class="st-sec"><h3>Most read <small>people, ${span}</small></h3>${bar(people(wk.filter(v=>v.event==='read'&&/^\d+$/.test(v.path)),v=>v.path).slice(0,8),nice)}</div>
    <div class="st-sec"><h3>Top pages <small>people, ${span}</small></h3>${bar(people(ev(wk,'view'),v=>v.path||'home').slice(0,8),nice)}</div>
    <div class="st-sec"><h3>Where they came from</h3>${bar(people(firsts,v=>refName(v.ref)).slice(0,8),k=>k)}</div>
    <div class="st-sec"><h3>Also ${span}</h3>${small.map(([n,l])=>`<div class="hb two"><span>${l}</span><b>${n.toLocaleString()}</b></div>`).join('')}</div>
  </div>
  ${searched.length?`<div class="st-sec"><h3>What people searched for</h3>${bar(searched,k=>k)}</div>`:''}
  <p class="empty" style="margin-top:18px">Ask Nota anything about these, like <b>"which issue did best this month?"</b></p>`;
}
})();
