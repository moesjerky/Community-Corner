/* NOTA v2 by MBWEBS: Stats tab. Giant scoreboard numbers for community-corner.org.
   Reads the site's own visit log (visits: at, event, path, ref, vid, mobile). No AI, no cost. */
(()=>{
const A=window.NA,{$,esc,sb}=A;
const DAY=864e5;
const PAGE={home:'Home',past:'Past issues',fun:'Fun Stuff',sponsors:'Sponsors',contact:'Contact',subscribe:'Subscribe',about:'About',advertise:'Advertise',submit:'Send it in',zmanim:'Shabbos times',search:'Search',writers:'Writers',popup:'Sign-up box'};
const nice=p=>/^\d+$/.test(p)?'Issue #'+p:(PAGE[p]||String(p||'?').replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()));
async function rows(fromMs){   // all visit rows since a time (1,000 at a time)
  const out=[],from=new Date(fromMs).toISOString();
  for(let k=0;k<40;k++){const r=(await sb.from('visits_real').select('at,event,path,ref,vid,mobile').gte('at',from).order('at').range(k*1000,k*1000+999)).data||[];out.push(...r);if(r.length<1000)break}
  return out;
}
const uniq=a=>new Set(a.map(v=>v.vid).filter(Boolean)).size;
const pct=(a,b)=>b?Math.round(100*(a-b)/b):null;
const delta=(a,b)=>{const p=pct(a,b);return p===null?'':`<em class="${p>=0?'up':'dn'}">${p>=0?'▲':'▼'} ${Math.abs(p)}%</em>`};
let timer=null;
A.render.stats=async el=>{
  el.innerHTML=`<div class="ph"><div><h1>Stats</h1><p>community-corner.org, live. Updates every minute. Robots that crawl the site don't count.</p></div></div><div id="st-b"><div class="ai-sh">Counting visitors</div></div>`;
  clearInterval(timer);timer=setInterval(()=>{if(A.tab==='stats'&&!document.hidden)paint(true)},60e3);
  paint(false);
};
async function paint(quiet){
  const box=$('st-b');if(!box)return;
  const now=Date.now(),t0=new Date();t0.setHours(0,0,0,0);
  let R;try{R=await rows(now-35*DAY)}catch(e){box.innerHTML=`<p class="empty">${esc(e.message)}</p>`;return}
  const since=ms=>R.filter(v=>new Date(v.at).getTime()>=ms),between=(a,b)=>R.filter(v=>{const t=new Date(v.at).getTime();return t>=a&&t<b});
  const live=uniq(since(now-5*60e3)),today=since(t0.getTime()),yest=between(t0.getTime()-DAY,t0.getTime());
  const wk=since(now-7*DAY),pw=between(now-14*DAY,now-7*DAY);
  const [subsAll,subsWk,subsPw]=await Promise.all([
    sb.from('subscribers').select('email',{count:'exact',head:true}).eq('unsubscribed',false),
    sb.from('subscribers').select('email',{count:'exact',head:true}).gte('created_at',new Date(now-7*DAY).toISOString()),
    sb.from('subscribers').select('email',{count:'exact',head:true}).gte('created_at',new Date(now-14*DAY).toISOString()).lt('created_at',new Date(now-7*DAY).toISOString())]);
  const reads=new Map(),pages=new Map(),refs=new Map();
  wk.forEach(v=>{if(v.event==='read'||(v.event==='view'&&/^\d+$/.test(v.path)))reads.set(v.path,(reads.get(v.path)||0)+1);if(v.event==='view')pages.set(v.path,(pages.get(v.path)||0)+1);
    const r=v.ref||'Direct / WhatsApp';refs.set(r,(refs.get(r)||0)+1)});
  const top=(m,n=6)=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,n);
  const bar=(list,lab)=>{const mx=Math.max(1,...list.map(x=>x[1]));return list.map(([k,n])=>`<div class="hb"><span>${esc(lab(k))}</span><i style="width:${Math.max(4,100*n/mx)}%"></i><b>${n}</b></div>`).join('')||'<p class="empty">Nothing yet this week.</p>'};
  // 30-day chart of daily visitors
  const days=[];for(let i=29;i>=0;i--){const d0=t0.getTime()-i*DAY;days.push({d:new Date(d0),n:uniq(between(d0,d0+DAY))})}
  const mx=Math.max(1,...days.map(d=>d.n));
  const chart=days.map(d=>`<div class="cb${d.d.getDay()===5?' fri':''}" title="${d.d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}: ${d.n} visitors"><i style="height:${Math.max(2,100*d.n/mx)}%"></i><span>${d.d.getDate()}</span></div>`).join('');
  const phones=wk.length?Math.round(100*wk.filter(v=>v.mobile).length/wk.length):0;
  box.innerHTML=`
  <div class="board">
    <div class="sb live"><b>${live}</b><span><i class="dot"></i>on the site right now</span></div>
    <div class="sb"><b>${uniq(today)}</b><span>visitors today</span><small>${uniq(yest)} yesterday</small></div>
    <div class="sb"><b>${uniq(wk)}</b><span>visitors this week ${delta(uniq(wk),uniq(pw))}</span><small>${uniq(pw)} the week before</small></div>
    <div class="sb"><b>${(subsAll.count||0).toLocaleString()}</b><span>subscribers</span><small>+${subsWk.count||0} this week ${delta(subsWk.count||0,subsPw.count||0)}</small></div>
    <div class="sb"><b>${wk.filter(v=>v.event==='view').length.toLocaleString()}</b><span>page views this week</span></div>
    <div class="sb"><b>${wk.filter(v=>v.event==='pdf').length.toLocaleString()}</b><span>PDF downloads this week</span></div>
    <div class="sb"><b>${phones}%</b><span>on phones</span></div>
    <div class="sb"><b>${wk.filter(v=>v.event==='subscribe').length}</b><span>sign-ups from the site</span><small>this week</small></div>
  </div>
  <div class="st-sec"><h3>Visitors, last 30 days <small>Fridays in lime</small></h3><div class="chart">${chart}</div></div>
  <div class="st-two">
    <div class="st-sec"><h3>Most read this week</h3>${bar(top(reads),nice)}</div>
    <div class="st-sec"><h3>Top pages</h3>${bar(top(pages),nice)}</div>
  </div>
  <div class="st-sec"><h3>Where they came from</h3>${bar(top(refs,8),k=>k==='email'?'The Friday email':k)}</div>
  <p class="empty" style="margin-top:18px">Ask Nota anything about these, like <b>"which issue did best this month?"</b></p>`;
}
})();
