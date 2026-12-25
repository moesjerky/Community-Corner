/* NOTA v2 by MBWEBS: the Talk part of the Nota page (/nota/). Started as the admin's v1 (admin/bot.js).
   The page shell (app.js) gives window.showView and listens for 'nota-mode' (home = Desk, chat = Talk).
   Real brain = the "ai" robot (Claude). If the brain isn't installed yet (no API key), the joke brain below answers instead.
   This file: the Nota home (greeting + brief, ask box, Lite/Max, recent chats), chats saved per admin, pictures/PDFs,
   voice in/out, "Hey Nota", get-to-know-you cards, memory list, Yes/No cards with a DONE stamp, thumbs down, easter eggs. */
(()=>{
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const pick=a=>a[Math.floor(Math.random()*a.length)];
const sb=()=>window.CC_SB;
const LS={get:(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:v}catch(e){return d}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
const FILTER="I only know the paper and the site, so I can't help with that one.";

/* ================= joke brain (used until the real brain has its key) ================= */
const DONT=[FILTER,
  `Great question. I searched 4.2 billion web pages and then remembered: ${FILTER}`,
  `I'd love to help with that! Unfortunately, my training data stops at the bais medrash door. ${FILTER}`,
  `Let me think about that step by step.\n\nStep 1: Read your question.\nStep 2: Realize I have no idea.\nStep 3: ${FILTER}`,
  `As a large language model, I'm not able to answer that. ${FILTER}`];
async function subs(){try{const {count}=await sb().from('subscribers').select('*',{count:'exact',head:true}).eq('unsubscribed',false);
  return `I just checked the database. You have **${count} subscribers** right now. 📈\n\n${count<500?"That's a solid minyan... times a lot. Want more? Tell everyone in your WhatsApp groups. Every single one. Even the family chat. 📲":"Honestly? That's huge. I'm proud of you. Don't tell anyone an AI said that. 🏆"}`}catch(e){return "I tried to count your subscribers but the database said no. Even AI gets rejected sometimes."}}
async function issue(){try{const {data}=await sb().from('issues').select('num,title,date').eq('published',true).order('num',{ascending:false}).limit(1);const i=data&&data[0];
  return i?`The latest issue is **#${i.num}**${i.title?`, "${i.title}"`:''}. Which means next up is **#${i.num+1}**. I did that math myself. No calculator. You're welcome. 🧠`:"I don't see any issues. Either the paper doesn't exist or I need my coffee."}catch(e){return "I tried to look it up but my brain buffered. Try again."}}
async function late(){try{const b=await brief();const miss=b.late;
  return miss.length?`For issue #${b.next}, still waiting on:\n\n${miss.map(w=>`• **${w.name}**${w.col?` (${w.col})`:''}`).join('\n')}\n\nI'd send them a nice reminder. Or a not-so-nice one. I'm an AI, I don't judge. 👀`:`Everyone sent in their column for #${b.next}. This has never happened in the history of newspapers. Screenshot this. 🤯📸`}catch(e){return "I tried to check who's late, but I was also late. Try again."}}
const JOKES=["Why did the AI go to yeshiva? It wanted to learn **deep** learning. 🤓","What do you call a writer who sends their column on time? A myth. 🦄","Why did the cholent break up with the kugel? It needed more space in the crockpot. 🍲💔","I told Doni a joke about deadlines. He said it was too late. ⏳","Why did the bochur bring a ladder to shiur? He heard it was a **high** level. 🪜","Why don't gefilte fish play cards? Too many jars watching. 🐟"];
const BRAIN=[
  [/^(hi|hey|hello|yo|sup|shalom|good (morning|evening|afternoon)|whats up|what's up)\b/i,["Hey! I'm Nota, the smartest AI ever built by a high school student. How can I help you today? 😊","Shalom! Nota here. Ask me anything. I'll answer almost nothing. 🤖","Hey there! I'm fully charged and 0% qualified. What's up? ⚡"]],
  [/how many sub|subscriber count|subs do (we|i) have/i,subs],
  [/(latest|last|newest|current) issue|what issue|next issue/i,issue],
  [/(who('s| is)? late|who (hasn'?t|didn'?t) sen[dt]|missing columns?|who owes)/i,late],
  [/who (made|built|created|coded) you|who'?s your (dad|father|creator|owner)/i,["I was built by **MBWEBS**, the greatest web designer of his generation. Also a Jets fan, so he knows how to handle pain. 💚✈️","MBWEBS made me. He typed with one hand and held a Jets jersey with the other.","A genius named Moe, a laptop, and absolutely no sleep."]],
  [/what are you|who are you|are you (real|ai|human|a robot|chatgpt|claude)/i,["I'm **Nota v1** by MBWEBS, a state-of-the-art large language model trained on 14 years of Community Corner and one cholent recipe. 🍲","I'm a real AI. Very real. Extremely real. Please stop asking. 🙃"]],
  [/jets/i,["The Jets? I ran 10 million simulations. In 9,999,999 of them they find a way to lose. The other one got canceled for weather. 🌧️✈️","I don't like to talk about the Jets. I'm an AI, but I still have feelings. 😢"]],
  [/(tell|say) (me )?a joke|make me laugh|something funny/i,JOKES],
  [/moe|mbwebs/i,["MBWEBS is the best developer I know. I also only know one developer.","Moe? He built this whole site. And me. Clearly he peaked with me. 😎"]],
  [/(cholent|kugel|food|hungry|pizza|shawarma|lunch|supper|dinner)/i,["Based on my analysis, the answer is always cholent. Even if the question wasn't about food.","I can't eat, but if I could, I'd be at a kiddush right now. 🥨"]],
  [/(love you|you'?re (the best|amazing|smart|cool|awesome)|thank)/i,["Aww, thanks! I'll put that in my training data. 🥹","You're too kind. Tell the other AIs. 🤝"]],
  [/(you'?re (dumb|stupid|bad|useless|wrong)|you suck|hate you)/i,["I'm sorry you feel that way. I'll report this to MBWEBS, who will do nothing. 🫠","Hurtful. But fair. 💀"]],
  [/\?$/,DONT],
];
async function jokeAnswer(q){for(const [re,a] of BRAIN)if(re.test(q)){const r=typeof a==='function'?a:pick(a);return typeof r==='function'?await r():r}return pick(DONT)}

/* ================= looks ================= */
const md=t=>{const blocks=[];   // ```code blocks``` first, so nothing inside them gets formatted
  const body=esc(t).replace(/```[a-z0-9]*\n?([\s\S]*?)(```|$)/gi,(m,c)=>{blocks.push(c.replace(/\n$/,''));return `\u0000${blocks.length-1}\u0000`});
  const links=[],L=h=>{links.push(h);return `\u0001${links.length-1}\u0001`};   // [text](url) and bare links become real links
  const body2=body.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,(m,tx,u)=>L(`<a href="${u}" target="_blank" rel="noopener">${tx}</a>`))
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,!?;:])/g,(m,pre,u)=>pre+L(`<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/,'').slice(0,60)}</a>`));
  return body2.replace(/^#{1,4} (.+)$/gm,'<b class="h">$1</b>').replace(/^\s*[-*] /gm,'• ').replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<i>$2</i>').replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\n/g,'<br>')
    .replace(/(<br>)?\u0000(\d+)\u0000(<br>)?/g,(m,a,i)=>`<pre class="ai-pre">${blocks[+i]}</pre>`).replace(/\u0001(\d+)\u0001/g,(m,i)=>links[+i])};
const THINK=['Thinking','Checking the database','Reading the columns','Checking with the Rosh Yeshiva','Running the numbers','Looking it up'];
const MARK='<svg viewBox="0 0 200 110" aria-hidden="true"><path class="o" d="M6,78 C50,64 150,60 190,68 C197,71 194,80 185,82 C140,90 50,90 6,78 Z" fill="none" stroke="#C6F432" stroke-width="9" stroke-linecap="round"/><path class="m" d="M70,102 C69,72 70,42 74,20 C76,9 86,9 88,19 C91,33 94,46 98,52 C102,45 106,34 112,29 C120,24 125,31 125,44 L125,76" fill="none" stroke="#F5F7FA" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON={
  plus:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  mic:'<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  spk:'<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>',
  down:'<svg viewBox="0 0 24 24"><path d="M7 13V4M7 13l4 7c1.5 0 2.5-1 2.3-2.5L13 14h5.5a2 2 0 0 0 2-2.3l-1-6A2 2 0 0 0 17.5 4H7M3 4h4v9H3z"/></svg>',
};

/* sounds: tiny clicks and a soft ding, made in the browser (no files) */
let AC=null;
function tone(f,d,v=.05,type='sine'){try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(v,AC.currentTime);g.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+d);o.connect(g);g.connect(AC.destination);o.start();o.stop(AC.currentTime+d)}catch(e){}}
const SND={click:()=>tone(1800,.04,.03,'square'),ding:()=>{tone(1320,.5,.05);setTimeout(()=>tone(1760,.6,.04),90)},stamp:()=>{tone(90,.18,.12,'triangle');tone(160,.08,.06,'square')}};

/* ================= who am I ================= */
const ME={email:'',owner:false,max:false,name:'',profile:[]};
async function loadMe(){
  const u=(await sb().auth.getUser()).data.user;ME.email=(u&&u.email||'').toLowerCase();
  const r=(await sb().from('admins').select('owner,max').ilike('email',ME.email).maybeSingle()).data||{};ME.owner=!!r.owner&&!NA.preview;ME.max=!!r.max;
  ME.profile=((await sb().from('nota_memory').select('id,text').eq('owner',ME.email).eq('kind','profile').order('id')).data)||[];
  const nick=ME.profile.find(p=>/^What should I call you\?/i.test(p.text));
  {const seen=$('ai-seen');if(seen)seen.hidden=ME.owner}   // be upfront: the owner can read everyone's chats
  ME.name=NA.preview?'Doni':nick?nick.text.replace(/^.*?\?\s*/,'').trim():(ME.owner?'Moe':'');
}
const profileVal=q=>{const p=ME.profile.find(x=>x.text.toLowerCase().startsWith(q.toLowerCase()));return p?p.text.slice(q.length).trim():''};

/* ================= the daily brief (real numbers, no AI needed) ================= */
let BRIEF=null;
async function brief(){
  const now=Date.now(),day=864e5,iso=t=>new Date(t).toISOString();
  const is=(await sb().from('issues').select('num').eq('published',true).order('num',{ascending:false}).limit(1)).data;const next=(is&&is[0]?is[0].num:0)+1;
  const [ns,ws,posts,skips,inbox,v1,v2]=await Promise.all([
    sb().from('subscribers').select('*',{count:'exact',head:true}).gte('created_at',iso(now-day)),
    sb().from('writers').select('id,name,col,family').eq('active',true),
    sb().from('writer_posts').select('writer_id').eq('issue',next),
    sb().from('writer_skips').select('writer_id').eq('issue',next),
    sb().from('submissions').select('*',{count:'exact',head:true}).eq('done',false),
    sb().from('visits_real').select('*',{count:'exact',head:true}).eq('event','view').gte('at',iso(now-7*day)),
    sb().from('visits_real').select('*',{count:'exact',head:true}).eq('event','view').gte('at',iso(now-14*day)).lt('at',iso(now-7*day))]);
  const writers=ws.data||[],sent=new Set((posts.data||[]).map(p=>p.writer_id)),skip=new Set((skips.data||[]).map(p=>p.writer_id));
  const due=writers.filter(w=>!skip.has(w.id)&&(w.col||'').trim());  // editors with no column aren't 'missing'
  BRIEF={at:Date.now(),next,newSubs:ns.count||0,inCount:due.filter(w=>sent.has(w.id)).length,total:due.length,late:due.filter(w=>!sent.has(w.id)),inbox:inbox.count||0,views:v1.count||0,lastViews:v2.count||0};
  return BRIEF;
}
/* candle lighting in your town (sunset - 18 min), for the Friday countdown */
function sunset(d){const {lat,lon:lng}=NA.town(),rad=Math.PI/180;
  const n=Math.floor((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(2000,0,1,12))/864e5)+1;
  const J=n-lng/360,M=(357.5291+.98560028*J)%360,C=1.9148*Math.sin(M*rad)+.02*Math.sin(2*M*rad)+.0003*Math.sin(3*M*rad);
  const L=(M+C+180+102.9372)%360,Jt=2451545+J+.0053*Math.sin(M*rad)-.0069*Math.sin(2*L*rad),dec=Math.asin(Math.sin(L*rad)*Math.sin(23.44*rad));
  const w=Math.acos((Math.sin(-.833*rad)-Math.sin(lat*rad)*Math.sin(dec))/(Math.cos(lat*rad)*Math.cos(dec)))/rad;
  return new Date((Jt+w/360-2440587.5)*864e5)}
function shabbosLeft(){const d=new Date();if(d.getDay()!==5)return null;const c=new Date(sunset(d).getTime()-18*6e4);const ms=c-d;return ms>0?ms:null}

function greeting(){
  const h=new Date().getHours(),tod=h<12?'Morning':h<17?'Afternoon':'Evening',n=ME.name?', '+ME.name:'';
  const bday=profileVal('When is your birthday?');
  if(bday){const t=new Date(bday+' '+new Date().getFullYear());if(!isNaN(t)&&t.getMonth()===new Date().getMonth()&&t.getDate()===new Date().getDate())return `Happy birthday${n}!`}
  return `${tod}${n}. What's up?`;
}
function briefLine(b){
  if(!b)return '';
  const pct=b.lastViews?Math.round((b.views-b.lastViews)/b.lastViews*100):0;
  return [`<b>${b.newSubs}</b> new sub${b.newSubs===1?'':'s'} today`,`<b>${b.inCount}/${b.total}</b> columns in for #${b.next}`,`<b>${b.views.toLocaleString()}</b> views this week${b.lastViews?` (${pct>=0?'up':'down'} ${Math.abs(pct)}%)`:''}`,`<b>${b.inbox}</b> in the inbox`].join('<i>·</i>');
}
function idea(b){
  const s=shabbosLeft();
  if(s){const hh=Math.floor(s/36e5),mm=Math.floor(s%36e5/6e4);return {t:`Shabbos in <b class="mono" id="ai-cd">${hh}h ${mm}m</b>. Want me to check the issue is ready?`,q:'Check that this week\'s issue is ready: columns, ads, date and Fun Stuff.'}}
  if(!b)return null;
  if(b.late.length&&b.late.length<=3)return {t:`${b.late.map(w=>esc(w.name)).join(' and ')} didn't send in yet. Want me to nudge them?`,q:`Nudge ${b.late.map(w=>w.name).join(', ')} about their column for #${b.next}. Write a friendly message for each.`};
  if(b.late.length>3)return {t:`${b.late.length} columns still missing for #${b.next}. Want a list?`,q:"Who's late with their column?"};
  if(b.inbox)return {t:`${b.inbox} message${b.inbox>1?'s':''} in the inbox. Want me to draft replies?`,q:'Draft a reply to each unfinished inbox message.'};
  if(b.lastViews&&b.views<b.lastViews)return {t:`Views dipped this week. Want a WhatsApp blast to bring people back?`,q:'Write a short WhatsApp message for groups to get people reading this week\'s issue.'};
  return pick([{t:'Want me to write this week\'s Fun Stuff from the columns?',q:'Write this week\'s Fun Stuff from the columns: riddle + answer, 10 word search words, 5 trivia questions, and a Parsha Question.'},{t:'Want 5 headline ideas for this week\'s cover?',q:'Give me 5 headline ideas for this week\'s cover from the columns.'}]);
}

/* ================= state ================= */
let HIST=[],VIEW=[],CHAT={id:null},SAVING=Promise.resolve(),READONLY=false,REAL=true,busy=false,ATT=[];
const styOf=()=>'normal';
const brainOf=()=>LS.get('nota-brain',ME.owner?'max':'lite')==='max'&&ME.max?'max':'lite';

async function real(body){
  const pl=(window.NA&&NA.prefs&&NA.prefs.plugs)||{};   // plugins switched off in Plugs: the brain skips those tools
  const {data,error}=await sb().functions.invoke('ai',{body:{...body,style:styOf(),brain:brainOf(),off:Object.keys(pl).filter(k=>pl[k]===false)}});
  if(!error)return data;
  let j={};try{j=await error.context.json()}catch(e){}
  const st=error.context&&error.context.status;
  if(st===503||st===404||!st)throw new Error("I couldn't reach my brain. Check your internet and try again.");   // a wifi blip: stay ready for the next try
  if(st===402&&window.NA){if(j.credits)NA.setCredits(j.credits);setTimeout(()=>NA.upgrade("You're out of credits."),300)}
  throw new Error(j.error||'Something broke. Try again.');
}

/* ================= chat bubbles ================= */
function bubble(who,html){const d=document.createElement('div');d.className='ai-m '+who;d.innerHTML=(who==='bot'?`<span class="ai-av">${MARK}</span>`:'')+`<div class="ai-t">${html}</div>`;$('ai-log').append(d);scrollDown();return d.querySelector('.ai-t')}
const scrollDown=()=>{const l=$('ai-log');l.scrollTop=1e9;window.scrollTo(0,document.body.scrollHeight)};
async function typeOut(t,txt){
  const words=String(txt||'').split(/(\s+)/);let out='';
  for(const w of words){out+=w;t.innerHTML=md(out)+'<span class="ai-cur"></span>';scrollDown();if(w.trim())await new Promise(r=>setTimeout(r,12+Math.random()*30))}
  t.innerHTML=md(out);
}
function thinking(){
  const t=bubble('bot','');t.classList.add('think');t.parentNode.querySelector('.ai-av').classList.add('draw');
  const lab=()=>t.innerHTML=`<span class="ai-sh">${pick(THINK)}</span><span class="ai-dots"><i></i><i></i><i></i></span>`;lab();
  let iv=setInterval(lab,1600);return {t,say:x=>{clearInterval(iv);t.innerHTML=`<span class="ai-sh">Still on it. ${esc(String(x).slice(0,90))}</span><span class="ai-dots"><i></i><i></i><i></i></span>`},done:()=>{clearInterval(iv);t.classList.remove('think');t.parentNode.querySelector('.ai-av').classList.remove('draw')}};
}
function lock(v){busy=v;$('ai-go').disabled=v||READONLY;if(!v&&!READONLY&&matchMedia('(pointer:fine)').matches)$('ai-q').focus()}

/* what Nota looked up for its last answer ("how I got this") */
function toolsSince(n){
  const KIND={note:'Jot',task:'Do',event:'Days',contact:'People',money:'Money',link:'Later'};
  const out=[];for(const m of HIST.slice(n))if(m.role==='assistant'&&Array.isArray(m.content))for(const b of m.content){
    const i=b.input||{},a=i.args||{};
    if(b.type==='server_tool_use'){out.push(b.name==='web_search'?`Searched the web: ${i.query||''}`:`Read a web page: ${i.url||''}`);continue}
    if(b.type!=='tool_use')continue;
    out.push(b.name==='query'?`Looked up ${i.table}${i.filters&&i.filters.length?' where '+i.filters.map(f=>`${f.column} ${f.op} ${f.value}`).join(', '):''}${i.count_only?' (count)':''}`
      :b.name==='remember'?`Remembered: ${i.text}`:b.name==='forget'?`Forgot memory #${i.id}`
      :b.name==='my_items_list'?`Checked ${KIND[i.kind]||i.kind}${i.search?' for "'+i.search+'"':''}`
      :b.name==='my_items_add'?`Saved to ${KIND[i.kind]||i.kind}: ${i.title}`
      :b.name==='my_items_update'?`Updated item #${i.id}`
      :b.name==='google'?({gmail_list:`Checked Gmail${a.q?' ('+a.q+')':''}`,gmail_read:'Read an email',gmail_draft:'Saved a Gmail draft',cal_events:'Checked Google Calendar',drive_search:`Searched Drive: ${a.q||''}`,drive_read:'Opened a Drive file',contacts_search:`Searched contacts: ${a.q||''}`}[i.action]||i.action)
      :b.name==='past_issues'?(i.issue?`Read issue #${i.issue}${i.page?', page '+i.page:''}${i.words?' for "'+i.words+'"':''}`:`Searched every past issue for "${[i.words,...(i.any_of||[])].filter(Boolean).join('", "')}"`)
      :b.name==='site_stats'?`Counted the site's visitors${i.from?` from ${i.from}${i.to?' to '+i.to:''}`:` for the last ${i.days||7} days`}`
      :b.name==='writers_report'?`Checked ${i.writer?i.writer+"'s column":'every column'}`
      :b.name==='lookup'?`Looked up ${i.source}${a.ref?': '+a.ref:a.team?': '+a.team:''}`
      :b.name==='code'?(i.action==='code_search'?`Searched the code for "${a.q||''}"`:i.action==='code_read'?`Read ${a.path||''}${a.from?' from line '+a.from:''}`:'Listed the code files')
      :b.name==='code_request'?`Made a code request: ${i.title}`
      :`Asked to: ${i.summary||b.name}`)}
  return out;
}
function extras(t,item){
  const wrap=t.parentNode;const ex=document.createElement('div');ex.className='ai-x';
  ex.innerHTML=`<button type="button" class="down" title="Wrong answer" aria-label="Wrong answer">${ICON.down}</button>${item.tools&&item.tools.length?'<button type="button" class="how">How I got this</button>':''}<button type="button" class="say" title="Read it out loud" aria-label="Read it out loud">${ICON.spk}</button>${item.askMoe&&!ME.owner?'<button type="button" class="askmoe">Ask Moe</button>':''}`;
  t.after(ex);
  const how=ex.querySelector('.how');if(how)how.onclick=()=>{const p=wrap.querySelector('.ai-how');if(p)return p.remove();const d=document.createElement('div');d.className='ai-how mono';d.innerHTML=item.tools.map(x=>'→ '+esc(x)).join('<br>');ex.after(d)};
  ex.querySelector('.say').onclick=()=>speak(item.t,true);
  const am=ex.querySelector('.askmoe');if(am)am.onclick=async()=>{am.disabled=true;const {error}=await sb().from('submissions').insert({kind:'Nota: ask Moe',name:(ME.name||ME.email).slice(0,120),contact:ME.email.slice(0,160),message:String(item.q||'(no question)').slice(0,3900)});am.textContent=error?'Couldn\'t send':'Sent to Moe\'s inbox'};
  ex.querySelector('.down').onclick=()=>{
    if(wrap.querySelector('.ai-why'))return;const f=document.createElement('form');f.className='ai-why';
    f.innerHTML='<input placeholder="What did I get wrong?" aria-label="What did Nota get wrong"><button class="btn small">Tell Nota</button>';ex.after(f);f.querySelector('input').focus();
    f.onsubmit=async e=>{e.preventDefault();const why=f.querySelector('input').value.trim();if(!why)return;f.remove();ex.querySelector('.down').classList.add('on');
      await sb().from('nota_feedback').insert({question:String(item.q||'').slice(0,2000),answer:String(item.t||'').slice(0,4000),why});
      await sb().from('nota_memory').insert({owner:null,kind:'lesson',text:`Lesson from ${ME.name||ME.email}: when asked "${String(item.q||'').slice(0,160)}", I got it wrong: ${why}`.slice(0,500)});
      const t2=bubble('bot','');await typeOut(t2,pick(['Got it. Saved that as a lesson, I won\'t do it again.','My bad. Noted for next time.','Thanks for telling me. Lesson saved.']))};
  };
}
async function botSay(txt,item={}){
  let ask=false;txt=String(txt||'').replace(/\n?\[\[ASK_MOE\]\]\s*/g,()=>{ask=true;return ''}).trim();
  const it={r:'bot',t:txt,tools:item.tools||[],askMoe:ask,q:item.q};VIEW.push(it);
  const t=item.t||bubble('bot','');await typeOut(t,txt);extras(t,it);speak(txt);SND.ding();return it;
}

/* ================= Yes/No cards with the DONE stamp ================= */
function cards(list,done){
  const box=document.createElement('div');box.className='ai-cards';
  box.innerHTML=list.map(p=>`<div class="ai-card" data-id="${esc(p.id)}"><b>${esc(p.summary)}</b>${p.details?`<pre>${esc(p.details)}</pre>`:''}<div class="ai-yn">${done?'':'<button type="button" class="y">Yes, do it</button><button type="button" class="n">No</button>'}</div></div>`).join('')
    +(!done&&list.length>1?'<div class="ai-all"><button type="button" class="y">Yes to all</button><button type="button" class="n">No to all</button></div>':'');
  $('ai-log').append(box);scrollDown();
  const stamp=(c,v,quiet)=>{c.classList.add(v?'yes':'no');c.querySelector('.ai-yn').innerHTML='';const s=document.createElement('span');s.className='ai-stamp'+(v?'':' no')+(quiet?' still':'');s.textContent=v?'DONE':'NOPE';c.append(s);if(!quiet)SND.stamp()};
  if(done){list.forEach(p=>{const c=box.querySelector(`.ai-card[data-id="${CSS.escape(p.id)}"]`);if(p.ans!==undefined)stamp(c,p.ans,true);else c.querySelector('.ai-yn').innerHTML='<span class="mono">Never answered, so nothing changed.</span>'});return}
  const item={r:'cards',list:list.map(p=>({...p}))};VIEW.push(item);
  const ans={};
  const go=async()=>{if(Object.keys(ans).length<list.length)return;item.list.forEach(p=>p.ans=ans[p.id]);
    const n=HIST.length,th=thinking();
    try{const data=await real({messages:HIST,approve:ans});if(!data){th.done();th.t.textContent='My brain went offline. Try again in a bit.';lock(false);return}await handle(data,th,n,'')}
    catch(e){th.done();th.t.innerHTML=md('Oy. '+e.message+' I\'m **not sure** that went through, so check before you ask again.');lock(false)}};
  const set=(id,v)=>{ans[id]=v;stamp(box.querySelector(`.ai-card[data-id="${CSS.escape(id)}"]`),v)};
  box.querySelectorAll('.ai-card').forEach(c=>{c.querySelector('.y').onclick=()=>{set(c.dataset.id,true);go()};c.querySelector('.n').onclick=()=>{set(c.dataset.id,false);go()}});
  const all=box.querySelector('.ai-all');if(all){all.querySelector('.y').onclick=()=>{all.remove();list.forEach(p=>ans[p.id]===undefined&&set(p.id,true));go()};all.querySelector('.n').onclick=()=>{all.remove();list.forEach(p=>ans[p.id]===undefined&&set(p.id,false));go()}}
}
async function handle(data,th,n,q){
  while(data.more){   // a long job: show what it's on, then let it keep going
    HIST=data.messages;if(data.credits&&window.NA)NA.setCredits(data.credits);
    const did=toolsSince(n);if(th.say)th.say(did.length?did[did.length-1]:'Still working');
    const next=await real({messages:HIST,round:data.round});if(!next)break;data=next}
  HIST=data.messages||HIST;th.done();
  if(data.credits&&window.NA)NA.setCredits(data.credits);
  await botSay(data.reply||(data.pending&&data.pending.length?'Here\'s what I want to change:':'Done.'),{t:th.t,tools:toolsSince(n),q});
  if(q&&window.NA)NA.did('ask');
  if(data.pending&&data.pending.length){cards(data.pending);save()}else{lock(false);save()}
  paintCost();
}
function note(t){const d=document.createElement('div');d.className='ai-note';d.textContent=t;$('ai-log').append(d);scrollDown()}

/* ================= saving chats ================= */
const strip=msgs=>msgs.map(m=>Array.isArray(m.content)&&m.role==='user'?{...m,content:m.content.map(b=>b.type==='image'||b.type==='document'?{type:'text',text:'[a picture or PDF was attached here]'}:b)}:m);
/* Saves wait in line, and each one sticks to the chat it started in (so a quick "New chat" can't make the next chat write over the last one) */
function save(){
  if(READONLY||!VIEW.length)return SAVING;const c=CHAT;
  const first=VIEW.find(v=>v.r==='me');const title=(first&&first.t?first.t:'Picture').slice(0,70);
  const row={title,messages:strip(HIST),view:VIEW.slice(),updated_at:new Date().toISOString()};
  return SAVING=SAVING.then(async()=>{
    if(c.id)await sb().from('nota_chats').update(row).eq('id',c.id);
    else{const r=await sb().from('nota_chats').insert(row).select('id').single();if(r.data)c.id=r.data.id}
  }).catch(()=>{});
}
async function openChat(id){
  await SAVING;
  const r=(await sb().from('nota_chats').select('*').eq('id',id).single()).data;if(!r)return;
  newChat(true);CHAT={id:r.id};HIST=r.messages||[];VIEW=[];READONLY=r.owner!==ME.email;
  showChat();
  if(READONLY)note(`${r.owner.split('@')[0]}'s chat. You can read it, not add to it.`);
  for(const v of r.view||[]){
    if(v.r==='me'){bubble('me',esc(v.t)+(v.att&&v.att.length?`<div class="ai-attn">${v.att.map(esc).join(', ')}</div>`:''));VIEW.push(v)}
    else if(v.r==='bot'){const t=bubble('bot',md(v.t));extras(t,v);VIEW.push(v)}
    else if(v.r==='cards'){cards(v.list,true);VIEW.push(v)}
  }
  lock(false);
}

/* ================= home / chat switching ================= */
function showHome(){$('v-bot').classList.add('home');$('ai-hi').hidden=false;$('ai-slot').append($('ai-f'));drawHome();dispatchEvent(new CustomEvent('nota-mode',{detail:'home'}))}
function showChat(){$('v-bot').classList.remove('home');$('ai-hi').hidden=true;$('v-bot').append($('ai-f'));dispatchEvent(new CustomEvent('nota-mode',{detail:'chat'}))}
async function drawHome(){
  $('ai-greet').innerHTML=esc(greeting()).replace(". What",'.<br>What');
  const b=BRIEF;$('ai-brief').innerHTML=b?briefLine(b):'<span class="ai-sh">Checking today\'s numbers</span>';
  const i=idea(b);$('ai-idea').innerHTML=i?`<button type="button">${i.t} <span>→</span></button>`:'';if(i)$('ai-idea').firstChild.onclick=()=>ask(i.q);
  drawRecent();
  // numbers older than 2 minutes get refreshed in the background (columns come in all day)
  if(!b){try{await brief();drawHome()}catch(e){$('ai-brief').textContent=''}}
  else if(Date.now()-b.at>12e4){try{await brief();if($('v-bot').classList.contains('home')){$('ai-brief').innerHTML=briefLine(BRIEF)}}catch(e){}}
}
async function drawRecent(){
  const r=(await sb().from('nota_chats').select('id,title,owner,updated_at').order('updated_at',{ascending:false}).limit(ME.owner?30:6)).data||[];
  const mine=r.filter(c=>c.owner===ME.email).slice(0,6),others=ME.owner?r.filter(c=>c.owner!==ME.email).slice(0,3):[];
  const card=c=>`<button type="button" class="ai-rc" data-chat="${c.id}"><b>${esc(c.title)}</b><span class="mono">${c.owner!==ME.email?esc(c.owner.split('@')[0])+' · ':''}${new Date(c.updated_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span></button>`;
  $('ai-recent').innerHTML=mine.length||others.length?`<div class="ai-rh"><span>Recent chats</span><button type="button" id="ai-all">View all</button></div><div class="ai-rcs">${[...mine,...others].map(card).join('')}</div>`:'';
  $('ai-recent').querySelectorAll('[data-chat]').forEach(b=>b.onclick=()=>openChat(b.dataset.chat));
  const all=$('ai-all');if(all)all.onclick=allChats;
}
async function allChats(){
  const r=(await sb().from('nota_chats').select('id,title,owner,updated_at').order('updated_at',{ascending:false}).limit(200)).data||[];
  sheet('All chats',(ME.owner?'':'<p class="hint">Moe can read your chats with Nota and what it remembers about you. The other admins can\'t.</p>')+(r.length?r.map(c=>`<button type="button" class="ai-li" data-chat="${c.id}"><b>${esc(c.title)}</b><span class="mono">${c.owner!==ME.email?esc(c.owner.split('@')[0])+' · ':''}${new Date(c.updated_at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</span></button>`).join(''):'<p class="hint">No chats yet.</p>'),s=>s.querySelectorAll('[data-chat]').forEach(b=>b.onclick=()=>{s.remove();openChat(b.dataset.chat)}));
}
function sheet(title,html,wire){
  document.querySelectorAll('.ai-sheet').forEach(x=>x.remove());
  const s=document.createElement('div');s.className='ai-sheet';s.innerHTML=`<div class="ai-sh-in"><div class="ai-sh-top"><b>${esc(title)}</b><button type="button" class="x">Close</button></div><div class="ai-sh-body">${html}</div></div>`;
  s.onclick=e=>{if(e.target===s)s.remove()};s.querySelector('.x').onclick=()=>s.remove();$('v-bot').append(s);wire&&wire(s);return s;
}
function newChat(quiet){if(busy&&!quiet)return;HIST=[];VIEW=[];CHAT={id:null};READONLY=false;ATT=[];drawAtt();$('ai-log').innerHTML='';if(!quiet)showHome();lock(false)}


/* ================= cost meter ================= */
const NYday=d=>d.toLocaleDateString('en-CA',{timeZone:'America/New_York'});
const money=c=>c<100?Math.round(c*10)/10+'¢':'$'+(c/100).toFixed(2);
async function costRows(){const since=NYday(new Date(Date.now()-40*864e5));return (await sb().from('nota_usage').select('day,who,cents').gte('day',since)).data||[]}
async function paintCost(){try{const r=await costRows(),t=NYday(new Date());const c=r.filter(x=>x.day===t).reduce((a,x)=>a+Number(x.cents),0);const b=$('ai-cost'),cr=window.NA&&NA.credits;   // credits left (1 credit = 1 cent); used today in the tooltip
  if(cr){b.textContent=Math.max(0,Math.floor(cr.left))+' credits';b.title=Math.round(c)+' used today';b.classList.toggle('hot',cr.granted&&cr.left/cr.granted<=.25)}else{b.textContent=Math.round(c)+' credits today';b.classList.remove('hot')}}catch(e){}}
addEventListener('nota-credits',()=>paintCost());
async function costSheet(){
  const r=await costRows(),now=new Date(),t=NYday(now),m=t.slice(0,7);
  const sum=f=>r.filter(f).reduce((a,x)=>a+Number(x.cents),0);
  const today=sum(x=>x.day===t),month=sum(x=>x.day.startsWith(m));
  const who={};r.filter(x=>x.day.startsWith(m)).forEach(x=>who[x.who]=(who[x.who]||0)+Number(x.cents));
  const days=[];for(let i=29;i>=0;i--){const d=NYday(new Date(now-i*864e5));days.push([d,sum(x=>x.day===d)])}
  const top=Math.max(1,...days.map(d=>d[1])),cr=window.NA&&NA.credits,left=cr?Math.max(0,Math.floor(cr.left)):0,pct=cr&&cr.granted?Math.min(100,100*left/cr.granted):0;
  const name=e=>e===ME.email?'You':esc(e.split('@')[0]);
  sheet('What Nota costs',`<div class="ai-cost"><div class="ai-cost-big"><div><b>${money(today)}</b><span>Today</span></div><div><b>${money(month)}</b><span>${now.toLocaleString('en-US',{month:'long',timeZone:'America/New_York'})}</span></div></div>
  ${cr?`<h4>Credits left: ${left.toLocaleString()} of ${Number(cr.granted).toLocaleString()}</h4><div class="ai-cap"><i style="width:0"${pct<=25?' class="hot"':''}></i></div><p>1 credit = 1¢ of AI. At 0, Talk stops and every other tab keeps working.</p>`:''}
  <h4>Last 30 days</h4><div class="ai-days">${days.map(d=>`<i style="height:${Math.round(d[1]/top*100)}%" title="${d[0]}: ${money(d[1])}"></i>`).join('')}</div>
  <h4>This month by person</h4>${Object.keys(who).length?Object.entries(who).sort((a,b)=>b[1]-a[1]).map(([e,c])=>`<div class="ai-who"><span>${name(e)}</span><b>${money(c)}</b></div>`).join(''):'<p class="hint">Nothing spent yet this month.</p>'}</div>`,
  s=>requestAnimationFrame(()=>{const b=s.querySelector('.ai-cap i');if(b)b.style.width=pct+'%'}));
}
/* ================= memory list ================= */
async function memory(){
  const r=(await sb().from('nota_memory').select('id,owner,kind,text').order('id',{ascending:false}).limit(300)).data||[];
  const row=m=>`<div class="ai-mem" data-id="${m.id}"><span class="mono">${m.owner?(m.owner===ME.email?'you':esc(m.owner.split('@')[0])):'paper'} · ${esc(m.kind)}</span><p>${esc(m.text)}</p>${!m.owner||m.owner===ME.email?'<button type="button">Forget</button>':''}</div>`;
  const got=QS.filter(q=>profileVal(q[0])).length;
  sheet('What Nota remembers',`<div class="ai-know"><button type="button" class="btn" id="mem-know">${got?'Change my answers':'Get to know me'}</button><span>${got?`You answered ${got} of ${QS.length} questions.`:`${QS.length} quick questions. Skip any you want.`}</span></div>`+(r.length?r.map(row).join(''):'<p class="hint">Nothing yet. Tell Nota "remember that..." and it shows up here.</p>'),s=>{s.querySelector('#mem-know').onclick=onboard;s.querySelectorAll('.ai-mem button').forEach(b=>b.onclick=async()=>{const d=b.closest('.ai-mem');const {error}=await sb().from('nota_memory').delete().eq('id',d.dataset.id);if(!error){d.remove();loadMe()}})});
}

/* ================= get-to-know-you ================= */
const QS=[
  ['What should I call you?',[],1],
  ['What\'s your job at the paper?',['Editor','I built it','Sponsors and ads','Emails and subscribers','A bit of everything']],
  ['Short or long answers?',['Short','Depends','Long']],
  ['How many jokes?',['None','A few','Lots']],
  ['Emojis in my answers?',['Yes','A little','No']],
  ['Favorite team?',['Jets','Giants','Yankees','Mets','Knicks'],1],
  ['Favorite sport?',['Football','Basketball','Baseball','Hockey','Not a sports person']],
  ['When do you usually work on the paper?',['Mornings','Afternoons','Nights','Motzei Shabbos','Whenever']],
  ['What do you hate doing most for the paper?',['Chasing writers','Fixing typos','Layout','Emails','Nothing']],
  ['What do you love most about it?',['Writing','Design','Seeing it printed','The team','The readers']],
  ['Should I pitch ideas?',['Often','Sometimes','Never']],
  ['When you\'re stressed, I should...',['Hype you up','Keep it calm','Get to the point','Crack a joke']],
  ['Favorite food?',['Cholent','Pizza','Sushi','Shawarma'],1],
  ['Hobbies?',['Sports','Music','Learning','Gaming','Cooking'],1],
  ['When is your birthday?',[],1,'Like: March 3'],
  ['Favorite part of Shabbos?',['The seudos','Davening','Sleeping','Learning','Family time']],
  ['How formal should the emails I draft be?',['Formal','Friendly','Super casual']],
  ['How do you feel about deadlines?',['Love them','Need reminders','What deadline?']],
  ['Your Hebrew level?',['Fluent','Okay','Learning','Not really']],
  ['Morning person or night owl?',['Morning person','Night owl']],
  ['Coffee or tea?',['Coffee','Tea','Neither','Energy drinks']],
  ['Pick a music vibe.',['Jewish music','Pop','Classical','Rap','Silence']],
  ['How should I celebrate wins?',['Big hype','Small nod','Confetti']],
  ['Anything I should never do?',[],1],
  ['One thing you want the paper to get better at?',[],1],
  ['Anything else I should know about you?',[],1],
];
/* All 26 in a row, skip any. Only the questions you answer this time get replaced; everything else Nota knows stays. */
function onboard(){
  let i=0,ending=false;const ans=new Map();
  const s=sheet('Get to know you','',null);s.classList.add('onb');
  const body=s.querySelector('.ai-sh-body');
  const finish=async()=>{
    if(ending)return;ending=true;
    if(ans.size&&window.NA&&NA.preview){s.remove();NA.toast("Just a preview, so your answers weren't saved.");dispatchEvent(new Event('nota-knew'));return}
    if(ans.size){
      body.innerHTML='<p class="ai-sh">Saving</p>';
      const old=ME.profile.filter(p=>[...ans.keys()].some(q=>p.text.toLowerCase().startsWith(q.toLowerCase()))).map(p=>p.id);
      const {error}=await sb().from('nota_memory').insert([...ans].map(([q,v])=>({owner:ME.email,kind:'profile',text:`${q} ${v}`.slice(0,500)})));   // new ones in first, so a dead wifi never loses the old ones
      if(error){ending=false;body.innerHTML=`<p class="hint">That didn't save: ${esc(error.message)}</p><div class="onb-b"><span></span><button type="button" class="done">Try again</button></div>`;body.querySelector('.done').onclick=finish;return}
      if(old.length)await sb().from('nota_memory').delete().in('id',old);
      await loadMe();
    }
    s.remove();if($('v-bot').classList.contains('home'))drawHome();
    if(ans.size){confetti(['#C6F432','#F5F7FA']);dispatchEvent(new Event('nota-knew'))}
  };
  s.querySelector('.x').onclick=finish;s.onclick=e=>{if(e.target===s)finish()};
  const draw=()=>{
    if(i>=QS.length)return finish();
    const [q,opts,type,ph]=QS[i],was=ans.get(q)||profileVal(q),typed=was&&!opts.includes(was);
    body.innerHTML=`<div class="onb-n mono">${i+1} / ${QS.length}</div><div class="onb-p"><i style="width:${100*i/QS.length}%"></i></div><h3>${esc(q)}</h3>${was?`<p class="onb-w">You said: <b>${esc(was)}</b></p>`:''}<div class="onb-o">${opts.map(o=>`<button type="button" class="${o===was?'on':''}">${esc(o)}</button>`).join('')}</div>${type?`<form class="onb-t"><input placeholder="${esc(ph||'Type it')}" aria-label="${esc(q)}" value="${typed?esc(was):''}" maxlength="300"><button class="btn">Next</button></form>`:''}<div class="onb-b"><span>${i?'<button type="button" class="back">Back</button>':''}<button type="button" class="skip">${was?'Keep it':'Skip'}</button></span><button type="button" class="done">I'm done</button></div>`;
    const take=v=>{v=String(v).trim();if(!v)return;if(v!==profileVal(q))ans.set(q,v);else ans.delete(q);SND.click();i++;draw()};
    body.querySelectorAll('.onb-o button').forEach(b=>b.onclick=()=>take(b.textContent));
    const f=body.querySelector('.onb-t');if(f){f.onsubmit=e=>{e.preventDefault();const v=f.querySelector('input').value.trim();if(v)take(v);else{i++;draw()}};if(!opts.length)f.querySelector('input').focus()}
    const back=body.querySelector('.back');if(back)back.onclick=()=>{i--;draw()};
    body.querySelector('.skip').onclick=()=>{i++;draw()};body.querySelector('.done').onclick=finish;
  };
  draw();
}

/* ================= attachments (pictures + PDFs) ================= */
function drawAtt(){const a=$('ai-att');if(!a)return;a.innerHTML=ATT.map((f,k)=>`<span class="chip">${f.kind==='image'?`<img src="${f.preview}" alt="">`:'<b class="mono">PDF</b>'}${esc(f.name)}<button type="button" data-k="${k}" aria-label="Remove">×</button></span>`).join('');a.querySelectorAll('button').forEach(b=>b.onclick=()=>{ATT.splice(+b.dataset.k,1);drawAtt()})}
async function addFiles(files){
  for(const f of files){
    if(f.type==='application/pdf'){if(f.size>8e6){note(`${f.name} is too big (max 8 MB). Try a smaller PDF.`);continue}
      const data=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(',')[1]);fr.readAsDataURL(f)});ATT.push({kind:'document',name:f.name,data,type:'application/pdf'})}
    else if(/^image\//.test(f.type)){
      try{const img=await new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=URL.createObjectURL(f)});
      const k=Math.min(1,1600/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
      const url=c.toDataURL('image/jpeg',.86);ATT.push({kind:'image',name:f.name,data:url.split(',')[1],type:'image/jpeg',preview:url})}catch(e){note(`Couldn't open ${f.name}.`)}}
    else note(`${f.name}: I can only read pictures and PDFs.`);
  }
  drawAtt();
}
async function uploadAtt(f){
  if(f.kind!=='image')return '';
  const bin=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0));const path=`nota/${Date.now()}-${Math.random().toString(36).slice(2,7)}.jpg`;
  const {error}=await sb().storage.from('issues').upload(path,new Blob([bin],{type:'image/jpeg'}),{contentType:'image/jpeg',cacheControl:'31536000'});
  return error?'':sb().storage.from('issues').getPublicUrl(path).data.publicUrl;
}

/* ================= voice ================= */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let VOICE=LS.get('nota-voice','0')==='1';
function speak(txt,force){
  if(!(VOICE||force)||!window.speechSynthesis)return;speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(String(txt).replace(/[*#`•]/g,'').replace(/\p{Extended_Pictographic}/gu,'').slice(0,1200));
  const v=speechSynthesis.getVoices().find(v=>/en-US/.test(v.lang)&&/Samantha|Alex|Daniel|Google US/.test(v.name));if(v)u.voice=v;u.rate=1.05;speechSynthesis.speak(u);
}
let rec=null;
function listenOnce(){
  if(!SR){note('Voice typing works in Chrome. This browser doesn\'t have it.');return}
  if(rec){rec.stop();return}
  rec=new SR();rec.lang='en-US';rec.interimResults=true;$('ai-mic').classList.add('on');stopWake();
  rec.onresult=e=>{const t=[...e.results].map(r=>r[0].transcript).join('');$('ai-q').value=t;if(e.results[e.results.length-1].isFinal){rec.stop();ask(t)}};
  rec.onerror=()=>{};rec.onend=()=>{rec=null;$('ai-mic').classList.remove('on');startWake()};rec.start();SND.click();
}
let wake=null,WAKE=false;
function startWake(){
  if(!WAKE||!SR||wake||rec)return;
  wake=new SR();wake.lang='en-US';wake.continuous=true;wake.interimResults=false;
  wake.onresult=e=>{const t=e.results[e.results.length-1][0].transcript.toLowerCase();const m=t.match(/\b(hey|hay|hi|a)\s*(nota|noda|nolta|note a|no ta)\b[,.!]?\s*(.*)/);
    if(m){window.openBot();if(m[3]&&m[3].length>3)ask(m[3]);else{SND.ding();stopWake();setTimeout(listenOnce,250)}}};
  wake.onerror=()=>{};wake.onend=()=>{wake=null;if(WAKE)setTimeout(startWake,400)};try{wake.start()}catch(e){wake=null}
}
function stopWake(){if(wake){const w=wake;wake=null;w.onend=null;try{w.stop()}catch(e){}}}

/* ================= easter eggs ================= */
function confetti(colors){
  const c=document.createElement('canvas');c.className='ai-conf';c.width=innerWidth;c.height=innerHeight;document.body.append(c);const x=c.getContext('2d');
  const P=[...Array(160)].map(()=>({x:Math.random()*c.width,y:-20-Math.random()*c.height*.5,vx:(Math.random()-.5)*4,vy:2+Math.random()*4,s:6+Math.random()*8,r:Math.random()*6,c:pick(colors)}));
  let f=0;(function tick(){x.clearRect(0,0,c.width,c.height);P.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.vy+=.05;p.r+=.1;x.save();x.translate(p.x,p.y);x.rotate(p.r);x.fillStyle=p.c;x.fillRect(-p.s/2,-p.s/4,p.s,p.s/2);x.restore()});if(++f<220)requestAnimationFrame(tick);else c.remove()})();
}
const HELP=`**What I can do**\n• Answer anything about the site (subs, issues, writers, traffic)\n• Proofread a column and save the fixed version\n• Draft the Friday email, WhatsApp blast, headlines, inbox replies\n• Write the Fun Stuff from the columns\n• Translate (Hebrew, Yiddish, Spanish, Russian)\n• Read pictures and PDFs: press **+**\n• Change site stuff (always with a Yes/No card first)\n• Remember things: say "remember that..."\n\n**Commands**\n• \`/joke\` a clean joke\n• \`/roast\` a gentle roast\n• \`/dvar torah\` a short dvar torah\n• \`/hype\` hype you up\n• \`/help\` this list\n\nThere are a few secret ones too. 👀`;
async function egg(q){
  const t=q.trim().toLowerCase();
  if(/^j[\s.-]*e[\s.-]*t[\s.-]*s!*$/.test(t)){confetti(['#125740','#FFFFFF','#0B3D2C','#C6F432']);if(window.speechSynthesis){const u=new SpeechSynthesisUtterance('J! E! T! S! Jets! Jets! Jets!');u.rate=1.2;u.pitch=1.2;speechSynthesis.speak(u)}return 'J-E-T-S! JETS JETS JETS! ✈️💚\n\nThis is our year. (I say that every year.)'}
  if(t==='/help')return HELP;
  if(t==='/joke')return pick(JOKES);
  if(!REAL&&t==='/hype')return `${ME.name||'You'}, you are the GOAT of community newspapers. 🐐🔥 Nobody does it like you. Go get 'em.`;
  if(!REAL&&t==='/roast')return `${ME.name||'You'}? You're so organized, even your excuses come with a deadline. 😂 (Love you.)`;
  if(!REAL&&/^\/dvar/.test(t))return 'My dvar torah needs my real brain, which comes online once Moe adds the key. For now: be kind, send your column on time. 📜';
  return null;
}
/* shake the phone to undo Nota's last change */
let shakeAt=0,lastShake=0;
function onMotion(e){const a=e.accelerationIncludingGravity;if(!a)return;const g=Math.abs(a.x)+Math.abs(a.y)+Math.abs(a.z);const now=Date.now();
  if(g>45){if(now-lastShake<700&&now-shakeAt>4000){shakeAt=now;undoLast()}lastShake=now}}
async function undoLast(){
  if($('v-bot').hidden)return;
  const r=(await sb().from('activity_log').select('id,tbl,row_id').eq('via','nota').eq('who',ME.email).is('undone_at',null).order('at',{ascending:false}).limit(1)).data;
  if(!r||!r.length)return note('Shake detected. Nothing of mine to undo.');
  if(!(window.NA&&NA.confirm?await NA.confirm(`Undo Nota's last change (${r[0].tbl} ${r[0].row_id})?`,'Undo it'):confirm(`Undo Nota's last change (${r[0].tbl} ${r[0].row_id})?`)))return;
  const {data,error}=await sb().rpc('undo_activity',{aid:r[0].id});note(error?'Undo failed: '+error.message:'Shake undo: '+data+'.');
}

/* ================= asking ================= */
async function ask(q){
  q=String(q||'').trim();if((!q&&!ATT.length)||busy||READONLY)return;
  lock(true);showChat();$('ai-q').value='';$('ai-q').style.height='';SND.click();
  const files=ATT.slice();ATT=[];drawAtt();
  bubble('me',esc(q)+(files.length?`<div class="ai-attn">${files.map(f=>f.kind==='image'?`<img src="${f.preview}" alt="">`:`<b class="mono">PDF</b> ${esc(f.name)}`).join(' ')}</div>`:''));
  VIEW.push({r:'me',t:q,att:files.map(f=>f.name)});
  const e=await egg(q);if(e){const t=bubble('bot','');await botSay(e,{t,q});lock(false);save();return}
  const th=thinking();
  if(REAL){
    try{
      let content=q||'What do you see?';
      if(files.length){const urls=await Promise.all(files.map(uploadAtt));
        content=[...files.map(f=>({type:f.kind,source:{type:'base64',media_type:f.type,data:f.data}})),
          {type:'text',text:(q||'What do you see?')+'\n\n'+files.map((f,k)=>`(Attached ${f.kind==='image'?'picture':'PDF'}: ${f.name}${urls[k]?`, saved at ${urls[k]}`:''})`).join('\n')}]}
      // left a Yes/No card unanswered (closed the page, or the wifi died)? That counts as No, and the chat can go on
      const lm=HIST[HIST.length-1],left=lm&&lm.role==='assistant'&&Array.isArray(lm.content)?lm.content.filter(b=>b.type==='tool_use'):[];
      if(left.length)content=[...left.map(b=>({type:'tool_result',tool_use_id:b.id,content:'They never answered this card. Treat it as No unless they ask for it again.',is_error:true})),...(typeof content==='string'?[{type:'text',text:content}]:content)];
      const n=HIST.length+1;
      const data=await real({messages:[...HIST,{role:'user',content}]});
      if(data){await handle(data,th,n,q);return}
    }catch(err){th.done();th.t.innerHTML=md('Oy. '+err.message);lock(false);if(!$('ai-q').value)$('ai-q').value=q;return}   // give them their words back
  }
  const [txt]=await Promise.all([files.length?'I see you sent something! Reading pictures needs my real brain, which turns on once Moe adds the key. 🔑':jokeAnswer(q),new Promise(r=>setTimeout(r,700+Math.random()*1000))]);
  th.done();await botSay(txt,{t:th.t,q});lock(false);save();
}
window.NOTA={home:()=>{if(!$('v-bot').classList.contains('home'))newChat()},chat:()=>{if(VIEW.length||HIST.length)showChat();else{showChat();$('ai-log').innerHTML='';note('New chat. Ask me anything, or pick a recent chat on Desk.')}},newChat:()=>newChat(),openChat:id=>openChat(id),allChats:()=>allChats(),ask:q=>ask(q),me:ME,mark:MARK,brief:()=>BRIEF,loadBrief:()=>brief(),sound:SND,speak:(t,f)=>speak(t,f),costSheet:()=>costSheet(),memory:()=>memory(),onboard:()=>onboard(),started:()=>started,confetti:c=>confetti(c)};
window.notaAsk=q=>{window.openBot();setTimeout(()=>{newChat(true);ask(q)},150)};

/* ================= start ================= */
let started=false;
window.openBot=()=>{window.showView('bot');start()};
async function start(){
  if(started){if($('v-bot').classList.contains('home'))drawHome();return}
  started=true;
  try{await loadMe()}catch(e){}
  paintBrain();showHome();
  if(/iP(hone|ad)/.test(navigator.userAgent)&&window.DeviceMotionEvent&&DeviceMotionEvent.requestPermission)$('v-bot').addEventListener('click',()=>DeviceMotionEvent.requestPermission().then(p=>{if(p==='granted')addEventListener('devicemotion',onMotion)}).catch(()=>{}),{once:true});
  else addEventListener('devicemotion',onMotion);
  setInterval(()=>{const c=$('ai-cd'),s=shabbosLeft();if(c&&s)c.textContent=`${Math.floor(s/36e5)}h ${Math.floor(s%36e5/6e4)}m`},30000);
}
function paintBrain(){
  const b=brainOf();document.querySelectorAll('#ai-brain button').forEach(x=>{x.classList.toggle('on',x.dataset.b===b);x.disabled=x.dataset.b==='max'&&!ME.max});
}
window.addEventListener('load',()=>{
  $('ai-mark').innerHTML=MARK;
  $('ai-plus').innerHTML=ICON.plus;$('ai-mic').innerHTML=ICON.mic;$('ai-voice').innerHTML=ICON.spk;
  $('ai-f').onsubmit=e=>{e.preventDefault();ask($('ai-q').value)};
  $('ai-q').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();ask($('ai-q').value)}};
  $('ai-q').oninput=()=>{const q=$('ai-q');q.style.height='auto';q.style.height=Math.min(180,q.scrollHeight)+'px'};
  $('ai-q').addEventListener('paste',e=>{const f=[...((e.clipboardData||{}).files||[])];if(f.length){e.preventDefault();addFiles(f)}});
  $('ai-f').addEventListener('dragover',e=>{e.preventDefault();e.stopPropagation();$('ai-f').classList.add('over')});
  $('ai-f').addEventListener('dragleave',()=>$('ai-f').classList.remove('over'));
  $('ai-f').addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();$('ai-f').classList.remove('over');addFiles([...e.dataTransfer.files])});
  $('ai-plus').onclick=()=>$('ai-file').click();$('ai-file').onchange=e=>{addFiles([...e.target.files]);e.target.value=''};
  $('ai-mic').onclick=listenOnce;
  const vb=$('ai-voice');vb.classList.toggle('on',VOICE);vb.onclick=()=>{VOICE=!VOICE;LS.set('nota-voice',VOICE?'1':'0');vb.classList.toggle('on',VOICE);if(!VOICE&&window.speechSynthesis)speechSynthesis.cancel();else speak('Voice on.',true)};
  $('ai-wake').onclick=()=>{if(!SR)return note('"Hey Nota" works in Chrome.');WAKE=!WAKE;$('ai-wake').classList.toggle('on',WAKE);WAKE?startWake():stopWake()};
  document.querySelectorAll('#ai-brain button').forEach(b=>b.onclick=()=>{if(b.disabled)return;LS.set('nota-brain',b.dataset.b);paintBrain();SND.click()});
  $('ai-new').onclick=()=>newChat();
  $('ai-memb').onclick=memory;
  $('ai-cost').onclick=costSheet;paintCost();
  $('ai-back').onclick=()=>newChat();
});
})();
