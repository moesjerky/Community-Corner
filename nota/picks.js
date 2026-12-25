// NOTA v2 by MBWEBS: your picks. Sports teams, stocks, your town (weather + zmanim) and 24Six. Each admin has their own,
// saved in nota_prefs.data: teams [[league,id,name]] (id 'all' = a whole sport, like F1), stocks ["AAPL"], town {n,lat,lon,tz}, tfs [{n,u}].
// Teams come from ESPN (the big 4 leagues are typed in here, the other 1,900 are in teams.json, because ESPN's own lists don't load in a browser). Stocks come through the nota robot (CNBC).
(()=>{
const A=window.NA,{$,esc}=A;
const T=[["nfl","22","ari","Arizona Cardinals"],["nfl","1","atl","Atlanta Falcons"],["nfl","33","bal","Baltimore Ravens"],["nfl","2","buf","Buffalo Bills"],["nfl","29","car","Carolina Panthers"],["nfl","3","chi","Chicago Bears"],["nfl","4","cin","Cincinnati Bengals"],["nfl","5","cle","Cleveland Browns"],["nfl","6","dal","Dallas Cowboys"],["nfl","7","den","Denver Broncos"],["nfl","8","det","Detroit Lions"],["nfl","9","gb","Green Bay Packers"],["nfl","34","hou","Houston Texans"],["nfl","11","ind","Indianapolis Colts"],["nfl","30","jax","Jacksonville Jaguars"],["nfl","12","kc","Kansas City Chiefs"],["nfl","13","lv","Las Vegas Raiders"],["nfl","24","lac","Los Angeles Chargers"],["nfl","14","lar","Los Angeles Rams"],["nfl","15","mia","Miami Dolphins"],["nfl","16","min","Minnesota Vikings"],["nfl","17","ne","New England Patriots"],["nfl","18","no","New Orleans Saints"],["nfl","19","nyg","New York Giants"],["nfl","20","nyj","New York Jets"],["nfl","21","phi","Philadelphia Eagles"],["nfl","23","pit","Pittsburgh Steelers"],["nfl","25","sf","San Francisco 49ers"],["nfl","26","sea","Seattle Seahawks"],["nfl","27","tb","Tampa Bay Buccaneers"],["nfl","10","ten","Tennessee Titans"],["nfl","28","wsh","Washington Commanders"],["nba","1","atl","Atlanta Hawks"],["nba","2","bos","Boston Celtics"],["nba","17","bkn","Brooklyn Nets"],["nba","30","cha","Charlotte Hornets"],["nba","4","chi","Chicago Bulls"],["nba","5","cle","Cleveland Cavaliers"],["nba","6","dal","Dallas Mavericks"],["nba","7","den","Denver Nuggets"],["nba","8","det","Detroit Pistons"],["nba","9","gs","Golden State Warriors"],["nba","10","hou","Houston Rockets"],["nba","11","ind","Indiana Pacers"],["nba","12","lac","LA Clippers"],["nba","13","lal","Los Angeles Lakers"],["nba","29","mem","Memphis Grizzlies"],["nba","14","mia","Miami Heat"],["nba","15","mil","Milwaukee Bucks"],["nba","16","min","Minnesota Timberwolves"],["nba","3","no","New Orleans Pelicans"],["nba","18","ny","New York Knicks"],["nba","25","okc","Oklahoma City Thunder"],["nba","19","orl","Orlando Magic"],["nba","20","phi","Philadelphia 76ers"],["nba","21","phx","Phoenix Suns"],["nba","22","por","Portland Trail Blazers"],["nba","23","sac","Sacramento Kings"],["nba","24","sa","San Antonio Spurs"],["nba","28","tor","Toronto Raptors"],["nba","26","utah","Utah Jazz"],["nba","27","wsh","Washington Wizards"],["mlb","29","ari","Arizona Diamondbacks"],["mlb","11","ath","Athletics"],["mlb","15","atl","Atlanta Braves"],["mlb","1","bal","Baltimore Orioles"],["mlb","2","bos","Boston Red Sox"],["mlb","16","chc","Chicago Cubs"],["mlb","4","chw","Chicago White Sox"],["mlb","17","cin","Cincinnati Reds"],["mlb","5","cle","Cleveland Guardians"],["mlb","27","col","Colorado Rockies"],["mlb","6","det","Detroit Tigers"],["mlb","18","hou","Houston Astros"],["mlb","7","kc","Kansas City Royals"],["mlb","3","laa","Los Angeles Angels"],["mlb","19","lad","Los Angeles Dodgers"],["mlb","28","mia","Miami Marlins"],["mlb","8","mil","Milwaukee Brewers"],["mlb","9","min","Minnesota Twins"],["mlb","21","nym","New York Mets"],["mlb","10","nyy","New York Yankees"],["mlb","22","phi","Philadelphia Phillies"],["mlb","23","pit","Pittsburgh Pirates"],["mlb","25","sd","San Diego Padres"],["mlb","26","sf","San Francisco Giants"],["mlb","12","sea","Seattle Mariners"],["mlb","24","stl","St. Louis Cardinals"],["mlb","30","tb","Tampa Bay Rays"],["mlb","13","tex","Texas Rangers"],["mlb","14","tor","Toronto Blue Jays"],["mlb","20","wsh","Washington Nationals"],["nhl","25","ana","Anaheim Ducks"],["nhl","1","bos","Boston Bruins"],["nhl","2","buf","Buffalo Sabres"],["nhl","3","cgy","Calgary Flames"],["nhl","7","car","Carolina Hurricanes"],["nhl","4","chi","Chicago Blackhawks"],["nhl","17","col","Colorado Avalanche"],["nhl","29","cbj","Columbus Blue Jackets"],["nhl","9","dal","Dallas Stars"],["nhl","5","det","Detroit Red Wings"],["nhl","6","edm","Edmonton Oilers"],["nhl","26","fla","Florida Panthers"],["nhl","8","la","Los Angeles Kings"],["nhl","30","min","Minnesota Wild"],["nhl","10","mtl","Montreal Canadiens"],["nhl","27","nsh","Nashville Predators"],["nhl","11","nj","New Jersey Devils"],["nhl","12","nyi","New York Islanders"],["nhl","13","nyr","New York Rangers"],["nhl","14","ott","Ottawa Senators"],["nhl","15","phi","Philadelphia Flyers"],["nhl","16","pit","Pittsburgh Penguins"],["nhl","18","sj","San Jose Sharks"],["nhl","124292","sea","Seattle Kraken"],["nhl","19","stl","St. Louis Blues"],["nhl","20","tb","Tampa Bay Lightning"],["nhl","21","tor","Toronto Maple Leafs"],["nhl","129764","utah","Utah Mammoth"],["nhl","22","van","Vancouver Canucks"],["nhl","37","vgk","Vegas Golden Knights"],["nhl","23","wsh","Washington Capitals"],["nhl","28","wpg","Winnipeg Jets"]];
const LG={nfl:['football/nfl','NFL'],nba:['basketball/nba','NBA'],mlb:['baseball/mlb','MLB'],nhl:['hockey/nhl','NHL'],wnba:['basketball/wnba','WNBA'],
  cfb:['football/college-football','College football'],cbb:['basketball/mens-college-basketball','College basketball'],cbase:['baseball/college-baseball','College baseball'],ufl:['football/ufl','UFL'],
  mls:['soccer/usa.1','MLS'],nwsl:['soccer/usa.nwsl','NWSL'],epl:['soccer/eng.1','Premier League'],liga:['soccer/esp.1','La Liga'],bund:['soccer/ger.1','Bundesliga'],seri:['soccer/ita.1','Serie A'],lig1:['soccer/fra.1','Ligue 1'],ligamx:['soccer/mex.1','Liga MX'],natl:['soccer/fifa.world','World Cup'],afl:['australian-football/afl','AFL'],
  golf:['golf/pga','Golf'],f1:['racing/f1','F1'],nascar:['racing/nascar-premier','NASCAR'],indy:['racing/irl','IndyCar'],ufc:['mma/ufc','UFC'],atp:['tennis/atp','Tennis'],wta:['tennis/wta','Tennis']};
const ALL=[['golf','PGA Tour golf'],['f1','Formula 1'],['nascar','NASCAR Cup'],['indy','IndyCar'],['ufc','UFC fights'],['atp',"Men's tennis"],['wta',"Women's tennis"]].map(x=>[x[0],'all','',x[1]]);   // sports with no teams: you follow the whole thing
const E='https://site.api.espn.com/apis/site/v2/sports/';
const MAX={teams:15,stocks:10,tfs:24};
const save=async()=>{await A.savePrefs();A.did('picks')};
const look=()=>A.preview&&(A.toast('This is just a preview, so nothing changes here.'),true);   // Moe looking as Doni: these picks are Moe's own
const team=(l,id,n)=>LG[l]&&(T.find(t=>t[0]===l&&t[1]===String(id))||ALL.find(t=>t[0]===l)||(n?[l,String(id),'',String(n)]:null));

/* ---------- teams ---------- */
A.teams=()=>{if(Array.isArray(A.prefs.teams))return A.prefs.teams.map(x=>team(...x)).filter(Boolean);
  const t=T.find(t=>t[0]==='nfl'&&t[2]===A.me.team);return t?[t]:[]};   // the old single NFL pick still counts
const keepTeams=async L=>{A.prefs.teams=L.map(t=>[t[0],t[1],t[3]]);A.prefs.team=A.me.team=(L.find(t=>t[0]==='nfl')||[])[2]||'';await save()};   // .team = what the 7am email reads
const SC={},grab=u=>fetch(E+u).then(r=>{if(!r.ok)throw new Error('ESPN '+r.status);return r.json()});
const keep=(k,ms,f)=>{const c=SC[k];if(c&&Date.now()-c.at<ms)return c.p;const p=f();SC[k]={at:Date.now(),p};p.catch(()=>{delete SC[k]});return p};
const board=l=>keep('board'+l,6e4,()=>grab(LG[l][0]+'/scoreboard'+({cfb:'?groups=80&limit=300',cbb:'?groups=50&limit=400'}[l]||'')));
// one team's whole season, oldest first. Soccer keeps results and upcoming games apart; college football has to be asked for each part of the year
A.sched=([l,id])=>keep(l+id,3e5,async()=>{
  if(id==='all')return {events:((await board(l)).leagues?.[0]?.calendar||[]).filter(x=>x.label).map(x=>({date:x.startDate,shortName:x.label,name:x.label}))};
  const b=`${LG[l][0]}/teams/${id}/schedule`,d=new Date(),y=d.getFullYear()-(d.getMonth()<6?1:0);
  const L=await Promise.all((LG[l][0].startsWith('soccer/')?[b,b+'?fixture=true']:l==='cfb'?[`${b}?season=${y}&seasontype=2`,`${b}?season=${y}&seasontype=3`]:[b]).map(grab)),m=new Map();
  L.forEach(r=>(r.events||[]).forEach(e=>{if(e.competitions&&e.competitions[0])m.set(e.id,e)}));
  return {...L[0],events:[...m.values()].sort((a,b)=>new Date(a.date)-new Date(b.date))}});
const done=e=>e.competitions[0].status.type.completed;
// a sport with no teams: what's on now or who won last, and what's next
async function follow(t){
  const b=await board(t[0]),e=(b.events||[])[0],now=Date.now(),st=e?.status?.type||{},cs=e?.competitions||[],c=cs[cs.length-1],P=(c?.competitors||[]),nm=x=>x?.athlete?.displayName||'';
  const nx=((await A.sched(t)).events||[]).find(x=>new Date(x.date)>now&&x.shortName!==e?.name),rows=[];
  if(e){let x='',s='';
    if(c?.status?.type?.completed){const w=P.find(p=>p.winner)||(t[0]!=='ufc'&&P.find(p=>p.order===1));if(nm(w))x=t[0]==='ufc'?`${nm(w)} beat ${nm(P.find(p=>p!==w))}`:`${nm(w)} won${t[0]==='golf'&&w.score?' at '+w.score:''}`}
    else if(st.state==='in'&&c?.status?.type?.state==='in'){const w=P.find(p=>p.order===1);if(nm(w)&&t[0]!=='ufc')x=`${nm(w)} leads${t[0]==='golf'&&w.score?' at '+w.score:''}`}
    s=st.state==='pre'?A.when(e.date):st.state==='in'?'On now':new Date(e.endDate||e.date).toLocaleDateString('en-US',{month:'short',day:'numeric'});
    rows.push(`<div class="li"><span class="t">${esc(LG[t[0]][1])}</span><span>${esc(e.name)}${x?`<br><b>${esc(x)}</b>`:''}</span><span class="s">${esc(s)}</span></div>`)}
  if(nx)rows.push(`<div class="li"><span class="t">${rows.length?'NEXT':esc(LG[t[0]][1])}</span><span>${esc(nx.shortName)}</span><span class="s">${esc(new Date(nx.date).toLocaleDateString('en-US',{month:'short',day:'numeric'}))}</span></div>`);
  return {at:st.state==='in'?0:9e15,h:rows.join('')||quiet(t)};
}
const quiet=(t,s='No games right now')=>`<div class="li"><span class="t">${esc(LG[t[0]][1])}</span><span>${esc(t[3])}</span><span class="s">${s}</span></div>`;
async function card(t){
  if(t[1]==='all')return follow(t);
  const evs=(await A.sched(t)).events,now=Date.now();
  const last=[...evs].reverse().find(e=>new Date(e.date)<now&&done(e)),next=evs.find(e=>!done(e)&&new Date(e.date)>now-5*36e5);
  const lg=next&&new Date(next.date)-now<5*36e5?next:(last||next);if(!lg)return {at:8e15,h:quiet(t)};
  let g=lg;if(new Date(lg.date)<now&&!done(lg))g=((await board(t[0]).catch(()=>({}))).events||[]).find(e=>e.id===lg.id)||lg;   // on right now: the schedule has no score yet, the league's scoreboard does
  const c=g.competitions[0],h=c.competitors.find(x=>x.homeAway==='home'),a=c.competitors.find(x=>x.homeAway==='away');if(!h||!a)return {at:8e15,h:quiet(t)};
  const sc=x=>x.score==null?'':esc(x.score.displayValue??x.score),st=c.status.type;
  const mid=st.completed?'FINAL':st.state==='in'?esc(st.shortDetail):esc(new Date(g.date).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}))+'<br>'+A.time(g.date);
  const logo=x=>{const u=x.team.logos?.find(l=>l.rel?.includes('dark'))?.href||String(x.team.logo||'').replace('/500/','/500-dark/');return u?`<img src="${esc(u)}" alt="" onerror="this.remove()">`:''};   // the logos made for a black background
  const tm=(x,r)=>`<div class="tm${r?' r':''}">${r?'':logo(x)}${esc(x.team.shortDisplayName||x.team.abbreviation)}${r?logo(x):''}</div>`;
  return {at:st.state==='in'?0:Math.abs(new Date(g.date)-now),h:`<div class="score">${tm(a)}<div style="display:flex;gap:10px;align-items:center"><span class="pt">${st.state==='pre'?'':sc(a)}</span><span class="mid">${mid}</span><span class="pt">${st.state==='pre'?'':sc(h)}</span></div>${tm(h,1)}</div>
    ${next&&next!==lg?`<div class="li"><span class="t">NEXT</span><span>${esc(next.shortName)}</span><span class="s">${esc(A.when(next.date))}</span></div>`:''}`};
}
let more=false;   // more than 4 teams: the games closest to now come first, the rest wait behind a button
A.wSports=async fill=>{
  const L=A.teams();
  if(!L.length)return fill('w-nfl','<p style="margin:0;color:var(--mut);font-size:15px">Pick your teams in <b>Plugs</b>. Any sport, as many as 15.</p>');
  const C=(await Promise.all(L.map(t=>card(t).catch(()=>({at:9.1e15,h:quiet(t,"Couldn't load")}))))).sort((a,b)=>a.at-b.at);
  const draw=()=>{fill('w-nfl',(more?C:C.slice(0,4)).map(c=>c.h).join('')+(C.length>4?`<div class="bt" style="margin-top:14px"><button type="button" class="btn sm alt" id="sp-more">${more?'Show less':`Show all ${C.length}`}</button></div>`:''));const b=$('sp-more');if(b)b.onclick=()=>{more=!more;draw()}};
  draw();
};

/* ---------- stocks ---------- */
const DEF=['SPY','QQQ','DIA'];
A.wStocks=async fill=>{
  const mine=A.prefs.stocks||[],r=await A.backend('stocks',{syms:mine.length?mine:DEF});
  const L=r.stocks||[];if(!L.length)throw new Error('no prices');
  fill('w-stk',L.map(s=>`<div class="stk"><b>${esc(s.sym)}</b><span>${esc(s.name)}</span><em>$${esc(s.price)}</em><i class="${s.chg>=0?'':'dn'}">${s.chg>=0?'+':''}${esc(s.chg.toFixed(2))}%</i></div>`).join('')+(mine.length?'':'<p class="nx">The whole market. Pick your own in <b>Plugs</b>.</p>'));
};

/* ---------- town: weather, zmanim and the Shabbos warnings ---------- */
const HOME={n:'Monsey',lat:41.111,lon:-74.069,tz:'America/New_York'};
A.town=()=>{const t=A.prefs.town;return t&&isFinite(t.lat)&&isFinite(t.lon)&&t.tz?t:HOME};
A.townQ=()=>{const t=A.town();return `latitude=${t.lat}&longitude=${t.lon}&tzid=${encodeURIComponent(t.tz)}`};
async function findTown(q){
  const [name,st]=q.split(',').map(x=>x.trim());
  const r=await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=20&language=en`).then(r=>r.json());
  const S={ny:'new york',nj:'new jersey',ct:'connecticut',pa:'pennsylvania',fl:'florida',ca:'california',il:'illinois',md:'maryland',ma:'massachusetts',oh:'ohio',mi:'michigan',tx:'texas',ga:'georgia',nv:'nevada',az:'arizona',co:'colorado'};
  let L=(r.results||[]).filter(x=>x.timezone);if(st){const w=S[st.toLowerCase()]||st.toLowerCase();L=L.filter(x=>[x.admin1,x.country,x.country_code].some(v=>String(v||'').toLowerCase().startsWith(w)))}
  return L.slice(0,5).map(x=>({n:x.name,s:[x.admin1,x.country_code].filter(Boolean).join(', '),lat:+x.latitude.toFixed(3),lon:+x.longitude.toFixed(3),tz:x.timezone}));
}

/* ---------- 24Six: opens their own web player in a small window. They have no API, so Nota can't control it ---------- */
const TFS='https://24six.app/login';let W=null;
const okLink=u=>{try{const x=new URL(/^https?:/i.test(u)?u:'https://'+u);return x.protocol==='https:'&&/(^|\.)24six\.app$/i.test(x.hostname)&&!x.username&&!x.port?x.href:''}catch(e){return ''}};
A.play24=u=>{
  const url=okLink(u||TFS)||TFS;
  if(W&&!W.closed){if(u)W.location.href=url;W.focus();return true}
  W=window.open('about:blank','nota24six',`popup,width=440,height=${Math.min(820,screen.availHeight-80)},left=${Math.max(0,screen.availWidth-460)},top=40`);
  if(!W){A.toast('Your browser blocked the window. Allow pop-ups for this site.');return false}
  try{W.opener=null}catch(e){}   // their page can't reach back into Nota
  W.location.href=url;return true;
};
A.render.music=el=>{
  const L=A.prefs.tfs||[];
  el.innerHTML=`<div class="ph"><div><h1>24Six</h1><p>The player opens in a small window next to Nota. Log in there once with your 24Six account.</p></div><div class="tools"><button type="button" class="btn btn-xl" id="tf-open">Open the player</button></div></div>
    <div class="tf-l">${L.map((x,i)=>`<div class="tf"><button type="button" data-p="${i}">${esc(x.n)}</button><button type="button" class="tf-x" data-x="${i}" aria-label="Remove ${esc(x.n)}">Remove</button></div>`).join('')||'<p class="empty">No favorites yet. Add your first one below.</p>'}</div>
    <form class="tf-f" id="tf-f"><label>Name<input id="tf-n" maxlength="60" placeholder="Friday playlist" required></label><label>24Six link<input id="tf-u" inputmode="url" placeholder="https://24six.app/..." required></label><button class="btn" type="submit">Add favorite</button></form>
    <p class="msg" id="tf-m" role="status"></p><p class="nx">Open an album or playlist in the player, copy the address at the top of that window, and paste it here.</p>`;
  $('tf-open').onclick=()=>A.play24();
  el.querySelector('.tf-l').onclick=async e=>{const p=e.target.closest('[data-p]'),x=e.target.closest('[data-x]');
    if(p)return A.play24(L[p.dataset.p].u);
    if(x){if(look())return;if(!x.dataset.arm){x.dataset.arm=1;x.textContent='Sure?';return}A.prefs.tfs=L.filter((_,i)=>i!==+x.dataset.x);await save();A.render.music(el)}};
  $('tf-f').onsubmit=async e=>{e.preventDefault();if(look())return;const n=$('tf-n').value.trim(),u=okLink($('tf-u').value.trim());
    if(!n||!u){$('tf-m').textContent='That has to be a link from 24six.app.';return}
    if(L.length>=MAX.tfs){$('tf-m').textContent=`That's the most you can have (${MAX.tfs}). Remove one first.`;return}
    A.prefs.tfs=[...L,{n,u}];await save();A.render.music(el);$('tf-n').focus()};
};
const side=()=>{$('tfs-b').hidden=!A.plugOn('tfs')};addEventListener('nota-ready',side);
$('tfs-b').addEventListener('click',()=>{if(innerWidth>860)A.play24()});   // on a phone the tab opens first, so the player doesn't cover it

/* ---------- the pickers on the Plugs cards (tabs.js draws the cards and calls these) ---------- */
const row=(t,s,k,i)=>`<div class="li"><span>${esc(t)}</span><span class="s">${esc(s)}</span><button type="button" class="x" data-rm="${k}" data-i="${i}">Remove</button></div>`;
const add=(k,ph,extra='')=>`<form class="pk" data-add="${k}"><input ${extra} placeholder="${ph}" aria-label="${ph}" autocomplete="off"><button class="btn sm" type="submit">Add</button></form><p class="msg" role="status"></p>`;
A.pick={
  nfl:()=>A.teams().map((t,i)=>row(t[3],LG[t[0]][1],'teams',i)).join('')+add('teams','Type a team or a sport','list="tm-l"')+'<div class="tw"></div><datalist id="tm-l"></datalist>',
  stocks:()=>(A.prefs.stocks||[]).map((s,i)=>row(s,'','stocks',i)).join('')+add('stocks','Symbol, like AAPL','maxlength="8" autocapitalize="characters"'),
  weather:()=>`<div class="li"><span>${esc(A.town().n)}${A.town().s?', '+esc(A.town().s):''}</span>${A.prefs.town?'<button type="button" class="x" data-rm="town">Back to Monsey</button>':''}</div>`+add('town','Town, like Lakewood, NJ').replace('>Add<','>Find<')+'<div class="tw"></div>',
  tfs:()=>'<div class="bt"><button type="button" class="btn sm" data-tfs>Open 24Six</button></div>',
};
const norm=s=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
let BIG=null;const every=()=>BIG||(BIG=fetch('teams.json?v=1').then(r=>{if(!r.ok)throw 0;return r.json()}).then(L=>[...T,...ALL,...L.map(x=>[x[0],x[1],'',x[2]])]).catch(()=>{BIG=null;return [...T,...ALL]}));
const full=t=>`${t[3]} (${LG[t[0]][1]})`;
function findTeam(q,L){const n=norm(q);if(!n)return [];const f=t=>norm(full(t)),w=(' '+n+' ');
  const a=L.filter(t=>f(t)===n);if(a.length)return a;
  const b=L.filter(t=>norm(t[3])===n||norm(t[3]).endsWith(' '+n));if(b.length)return b;
  const c=L.filter(t=>(' '+f(t)+' ').includes(w));return c.length?c:n.length>2?L.filter(t=>f(t).includes(n)):[]}
A.pickWire=(el,again)=>{   // el = the Plugs grid, redrawn every time, so these are plain on-handlers on it
  el.addEventListener('submit',async e=>{const f=e.target.closest('[data-add]');if(!f)return;e.preventDefault();
    if(look())return;const k=f.dataset.add,inp=f.querySelector('input'),q=inp.value.trim(),m=f.nextElementSibling,b=f.querySelector('button');if(!q)return;m.textContent='';
    if(k==='teams'){const L=A.teams(),r=findTeam(q,await every()),box=f.parentNode.querySelector('.tw');box.innerHTML='';
      const put=async t=>{if(L.some(x=>x[0]===t[0]&&x[1]===t[1]))return m.textContent='You already have that one.';
        if(L.length>=MAX.teams)return m.textContent=`${MAX.teams} is the most. Remove one first.`;await keepTeams([...L,t]);again()};
      if(!r.length)return m.textContent="Couldn't find that. Try the city or the whole name.";
      if(r.length===1)return put(r[0]);
      const n0=norm(q);r.sort((a,b)=>norm(b[3]).startsWith(n0)-norm(a[3]).startsWith(n0));
      m.textContent=r.length>8?'Lots of those. Pick one, or type more of the name.':'Which one?';
      box.innerHTML=r.slice(0,8).map((t,i)=>`<button type="button" data-tm="${i}">${esc(t[3])}<small>${esc(LG[t[0]][1])}</small></button>`).join('');
      box.onclick=ev=>{const x=ev.target.closest('[data-tm]');if(x)put(r[x.dataset.tm])};return}
    b.disabled=true;
    try{
      if(k==='stocks'){const s=q.toUpperCase().replace(/^\$/,''),L=A.prefs.stocks||[];
        if(!/^[A-Z][A-Z.]{0,6}$/.test(s))return m.textContent='Type the short symbol, like NKE for Nike.';
        if(L.includes(s))return m.textContent='You already have that one.';if(L.length>=MAX.stocks)return m.textContent=`${MAX.stocks} is the most. Remove one first.`;
        const r=await A.backend('stocks',{syms:[s]});if(!(r.stocks||[]).length)return m.textContent=`Couldn't find "${s}". Check the symbol.`;
        A.prefs.stocks=[...L,s];await save();return again()}
      if(k==='town'){const L=await findTown(q),box=f.parentNode.querySelector('.tw');
        if(!L.length)return m.textContent="Couldn't find that town. Try it with the state, like Lakewood, NJ.";
        box.innerHTML=L.map((t,i)=>`<button type="button" data-tw="${i}">${esc(t.n)}<small>${esc(t.s)}</small></button>`).join('');
        box.onclick=async ev=>{const x=ev.target.closest('[data-tw]');if(!x)return;A.prefs.town=L[x.dataset.tw];await save();again()}}
    }catch(err){m.textContent="Couldn't check that right now. Try again."}finally{b.disabled=false}});
  el.addEventListener('click',async e=>{if(e.target.closest('[data-tfs]')){A.go('music');A.play24();return}
    const r=e.target.closest('[data-rm]');if(!r||look())return;const k=r.dataset.rm,i=+r.dataset.i;
    if(k==='teams')await keepTeams(A.teams().filter((_,j)=>j!==i));else{if(k==='town')delete A.prefs.town;else A.prefs[k]=(A.prefs[k]||[]).filter((_,j)=>j!==i);await save()}again()});
  every();   // start loading the team list; the suggestions go in when you click the box
  el.addEventListener('focusin',e=>{if(e.target.matches('[list="tm-l"]'))every().then(L=>{const d=$('tm-l');if(d&&!d.children.length)d.innerHTML=L.map(t=>`<option value="${esc(full(t))}">`).join('')})});
  side();
};
})();
