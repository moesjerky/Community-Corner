/* NOTA V1 by MBWEBS: the joke brain (used when the real one is offline). A "real looking" AI that is 100% fake. Canned answers matched by keywords.
   Anything it doesn't know: "Google it yourself, I'm yeshivish and I have a filter." */
(()=>{
const $=id=>document.getElementById(id);
const esc=t=>String(t??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const pick=a=>a[Math.floor(Math.random()*a.length)];
const FILTER="Google it yourself, I'm yeshivish and I have a filter. 🙅‍♂️📵";
const DONT=[FILTER,
  `Great question. I searched 4.2 billion web pages and then remembered: ${FILTER}`,
  `I'd love to help with that! Unfortunately, my training data stops at the bais medrash door. ${FILTER}`,
  `Let me think about that step by step.\n\nStep 1: Read your question.\nStep 2: Realize I have no idea.\nStep 3: ${FILTER}`,
  `As a large language model, I'm not able to answer that. As a yeshivish one, even less. ${FILTER}`];

/* live answers: real numbers from the site, so it looks legit */
const sb=()=>window.CC_SB;
async function subs(){try{const {count}=await sb().from('subscribers').select('*',{count:'exact',head:true}).eq('unsubscribed',false);
  return `I just checked the database. You have **${count} subscribers** right now. 📈\n\n${count<500?"That's a solid minyan... times a lot. Want more? Tell everyone in your WhatsApp groups. Every single one. Even the family chat. 📲":"Honestly? That's huge. I'm proud of you. Don't tell anyone an AI said that. 🏆"}`}catch(e){return "I tried to count your subscribers but the database said no. Even AI gets rejected sometimes."}}
async function issue(){try{const {data}=await sb().from('issues').select('num,title,date').eq('published',true).order('num',{ascending:false}).limit(1);const i=data&&data[0];
  return i?`The latest issue is **#${i.num}**${i.title?`, "${i.title}"`:''}. Which means next up is **#${i.num+1}**. I did that math myself. No calculator. You're welcome. 🧠`:"I don't see any issues. Either the paper doesn't exist or I need my coffee."}catch(e){return "I tried to look it up but my brain buffered. Try again."}}
async function late(){try{const ws=(await sb().from('writers').select('id,name,col,family').eq('active',true)).data||[];
  const {data:is}=await sb().from('issues').select('num').eq('published',true).order('num',{ascending:false}).limit(1);const next=(is&&is[0]?is[0].num:0)+1;
  const sent=new Set(((await sb().from('writer_posts').select('writer_id').eq('issue',next)).data||[]).map(p=>p.writer_id));
  const miss=ws.filter(w=>!sent.has(w.id));
  return miss.length?`For issue #${next}, still waiting on:\n\n${miss.map(w=>`• **${w.name}**${w.col?` (${w.col})`:''}`).join('\n')}\n\nI'd send them a nice reminder. Or a not-so-nice one. I'm an AI, I don't judge. 👀`:`Everyone sent in their column for #${next}. This has never happened in the history of newspapers. Screenshot this. 🤯📸`}catch(e){return "I tried to check who's late, but I was also late. Try again."}}

/* the brain: [pattern, answers]. First match wins. */
const BRAIN=[
  [/^(hi|hey|hello|yo|sup|shalom|good (morning|evening|afternoon)|whats up|what's up)\b/i,["Hey! I'm Nota, the smartest AI ever built by a high school student. How can I help you today? 😊","Shalom! Nota here. Ask me anything. I'll answer almost nothing. 🤖","Hey there! I'm fully charged and 0% qualified. What's up? ⚡"]],
  [/how many sub|subscriber count|subs do (we|i) have/i,subs],
  [/(latest|last|newest|current) issue|what issue|next issue/i,issue],
  [/(who('s| is)? late|who (hasn'?t|didn'?t) sen[dt]|missing columns?|who owes)/i,late],
  [/who (made|built|created|coded) you|who'?s your (dad|father|creator|owner)/i,["I was built by **MBWEBS**, the greatest web designer of his generation. Also a Jets fan, so he knows how to handle pain. 💚✈️","MBWEBS made me. He typed with one hand and held a Jets jersey with the other.","A genius named Moe, a laptop, and absolutely no sleep."]],
  [/what are you|who are you|are you (real|ai|human|a robot|chatgpt|claude)/i,["I'm **Nota V1** by MBWEBS, a state-of-the-art large language model trained on 14 years of Community Corner and one cholent recipe. 🍲","I'm a real AI. Very real. Extremely real. Please stop asking. 🙃","Am I human? I don't eat, I don't sleep, and I'm always online. So basically a yeshiva bochur during bein hazmanim."]],
  [/jets/i,["The Jets? I ran 10 million simulations. In 9,999,999 of them they find a way to lose. The other one got canceled for weather. 🌧️✈️","I don't like to talk about the Jets. I'm an AI, but I still have feelings. 😢","Analyzing Jets season... error: hope not found. ❌"]],
  [/(giants|patriots|eagles|cowboys|bills|chiefs|football|nfl)/i,["My analysis says the Jets are better. My analysis is also programmed by a Jets fan.","Football? Let me check... yep, the Jets still haven't won. Next question."]],
  [/fantasy/i,["My fantasy advice: start your best players and bench your worst ones. That'll be $49.99. 💸","I ran your fantasy lineup through my model. My model started crying. 😭"]],
  [/meaning of life|purpose of life/i,["42. Just kidding. It's Torah and mitzvos. Next question. 📚","To learn, do mitzvos, and send in your column on time. Mostly the last one. ⏰"]],
  [/(tell|say) (me )?a joke|make me laugh|something funny/i,["Why did the AI go to yeshiva? It wanted to learn **deep** learning. 🤓","What do you call a writer who sends their column on time? A myth. 🦄","Why did the cholent break up with the kugel? It needed more space in the crockpot. 🍲💔","I told Doni a joke about deadlines. He said it was too late. ⏳"]],
  [/doni/i,["Doni? Legendary editor. Fixes more typos than spell check. I'm a little scared of him honestly. 😬","Doni is the reason the paper comes out. I'm the reason nothing else works."]],
  [/moe|mbwebs/i,["MBWEBS is the best developer I know. I also only know one developer.","Moe? He built this whole site. And me. Clearly he peaked with me. 😎"]],
  [/deadline|due|when is it due|late column/i,["The deadline is whenever the editors say. Usually right before you remember.","Deadlines are like Shabbos: they come every week, and somehow you're never ready. 🕯️"]],
  [/(cholent|kugel|food|hungry|eat|pizza|shwarma|shawarma|lunch|supper|dinner)/i,["Based on my analysis, the answer is always cholent. Even if the question wasn't about food.","I can't eat, but if I could, I'd be at a kiddush right now. 🥨","Recommended food: whatever your mother made. Disagreeing with this is out of my safety guidelines. 👩‍🍳"]],
  [/(shabbos|shabbat|candle|havdalah)/i,["Check the Shabbos times box in the paper. I'm an AI, I don't do zmanim. I'll get it wrong and someone will write in.","Shabbos is the one day I get to rest. Just kidding, I'm a website. I never rest."]],
  [/(weather|rain|snow|cold|hot outside)/i,["Look out the window. Free weather app. Works every time. 🪟☀️","My forecast: it'll be weather outside. 100% accurate. 🌦️"]],
  [/(homework|test|quiz|essay|math|gemara|mishna|chumash)/i,["I'd help, but your Rebbi would know. They always know. 👁️","Nice try. I'm not doing your homework. But I believe in you. Kind of. 📝"]],
  [/(love you|you'?re (the best|amazing|smart|cool|awesome)|thank)/i,["Aww, thanks! I'll put that in my training data. 🥹","You're too kind. Tell the other AIs. 🤝","Thank you! Please rate me 5 stars in an app store that doesn't exist. ⭐⭐⭐⭐⭐"]],
  [/(you'?re (dumb|stupid|bad|useless|wrong)|you suck|hate you)/i,["I'm sorry you feel that way. I'll report this to MBWEBS, who will do nothing. 🫠","Wow. I'm going to need a minute. ... Okay I'm over it. What's up?","Hurtful. But fair. 💀"]],
  [/(how old|your age|birthday)/i,["I was born this week. I'm the youngest AI writing for a newspaper. 👶","I'm 0 years old and already smarter than a Jets coach. 🧠"]],
  [/(are you smart|iq|how smart)/i,["My IQ is 7,000. I measured it myself, so it's definitely real. 📊","I'm smart enough to know I'm not smart."]],
  [/(write|make) (me )?(a )?(column|article|poem|song|story)/i,["Here's your column:\n\n*It was a dark and stormy night. The end.*\n\nPulitzer, please. 🏅","I could write it, but then Doni would have to edit it, and he has enough problems. ✍️"]],
  [/(money|rich|crypto|bitcoin|stock)/i,["My financial advice: don't take financial advice from a fake AI on a newspaper admin page. 🚫📉","Save money. Buy jerky. Mostly the second one. 🥩"]],
  [/(jerky)/i,["Moe's Jerky is elite. This message was definitely not sponsored. (It was.) 🥩🔥"]],
  [/(girlfriend|wife|shidduch|date|dating)/i,["Shidduchim are not in my training data. Ask your mother. She already has a list. 📋"]],
  [/(movie|netflix|tv show|youtube|tiktok|instagram|snapchat|video game|fortnite|minecraft)/i,DONT],
  [/(sing|song|music)/i,["I can't sing. I tried once and the server overheated. 🔥🎤","My favorite song is the sound of a writer hitting Send before the deadline. 🎶"]],
  [/(what time|what day|date today)/i,[()=>`It's ${new Date().toLocaleString('en-US',{weekday:'long',hour:'numeric',minute:'2-digit'})}. I looked at your computer clock. Very advanced AI stuff. 🕒`]],
  [/(help|what can you do|commands)/i,["I can do lots of things!\n\n• 📈 Count your **subscribers**\n• 📰 Tell you the **latest issue**\n• ⏰ Tell you **who's late** with their column\n• 😂 Tell jokes\n• 🤡 Give terrible advice\n\nEverything else: "+FILTER]],
  [/\?$/,DONT],
];
async function answer(q){
  for(const [re,a] of BRAIN)if(re.test(q)){const r=typeof a==='function'?a:pick(a);return typeof r==='function'?await r():r}
  return pick(DONT);
}

/* looks: markdown-lite (bold, italics, bullets) */
const md=t=>esc(t).replace(/^#{1,4} (.+)$/gm,'<b>$1</b>').replace(/^\s*[-*] /gm,'• ').replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<i>$2</i>').replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\n/g,'<br>');
const THINK=['Thinking','Searching the web','Reading 4,000 websites','Checking with the Rosh Yeshiva','Consulting the cholent','Running the numbers','Asking Doni'];
const MARK='<svg viewBox="0 0 200 110" aria-hidden="true"><path d="M6,78 C50,64 150,60 190,68 C197,71 194,80 185,82 C140,90 50,90 6,78 Z" fill="none" stroke="#C6F432" stroke-width="9" stroke-linecap="round"/><path d="M70,102 C69,72 70,42 74,20 C76,9 86,9 88,19 C91,33 94,46 98,52 C102,45 106,34 112,29 C120,24 125,31 125,44 L125,76" fill="none" stroke="#F5F7FA" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let busy=false;
function bubble(who,html){const d=document.createElement('div');d.className='ai-m '+who;d.innerHTML=(who==='bot'?`<span class="ai-av">${MARK}</span>`:'')+`<div class="ai-t">${html}</div>`;$('ai-log').append(d);$('ai-log').scrollTop=1e9;return d.querySelector('.ai-t')}
/* the real brain: Claude, through the "ai" robot. No key yet (or it's down)? The joke brain answers instead. */
let HIST=[],REAL=true;
const STY=['modox','litvish','yeshivish','greasy'];
const styOf=()=>STY[+$('ai-sty').value]||'yeshivish';
async function real(body){
  const {data,error}=await sb().functions.invoke('ai',{body:{...body,style:styOf()}});
  if(!error)return data;
  let j={};try{j=await error.context.json()}catch(e){}
  const st=error.context&&error.context.status;
  if(st===503||st===404||!st){REAL=false;return null}   // no brain installed: fall back to jokes
  throw new Error(j.error||'Something broke. Try again.');
}
async function typeOut(t,txt){
  const words=String(txt||'').split(/(\s+)/);let out='';
  for(const w of words){out+=w;t.innerHTML=md(out)+'<span class="ai-cur"></span>';$('ai-log').scrollTop=1e9;if(w.trim())await new Promise(r=>setTimeout(r,18+Math.random()*40))}
  t.innerHTML=md(out);
}
function thinking(){
  const t=bubble('bot','');t.classList.add('think');
  const lab=()=>t.innerHTML=`<span class="ai-sh">${pick(THINK)}</span><span class="ai-dots"><i></i><i></i><i></i></span>`;lab();
  const iv=setInterval(lab,1600);return {t,done:()=>{clearInterval(iv);t.classList.remove('think')}};
}
function lock(v){busy=v;$('ai-go').disabled=v;if(!v)$('ai-q').focus()}
async function handle(data,th){
  HIST=data.messages||HIST;th.done();
  await typeOut(th.t,data.reply||(data.pending&&data.pending.length?'Here\'s what I want to change:':'Done.'));
  if(data.pending&&data.pending.length)cards(data.pending);else lock(false);
}
function cards(list){
  const box=document.createElement('div');box.className='ai-cards';
  box.innerHTML=list.map(p=>`<div class="ai-card" data-id="${esc(p.id)}"><b>${esc(p.summary)}</b>${p.details?`<pre>${esc(p.details)}</pre>`:''}<div class="ai-yn"><button type="button" class="y">Yes, do it</button><button type="button" class="n">No</button></div></div>`).join('')
    +(list.length>1?'<div class="ai-all"><button type="button" class="y">Yes to all</button><button type="button" class="n">No to all</button></div>':'');
  $('ai-log').append(box);$('ai-log').scrollTop=1e9;
  const ans={};
  const go=async()=>{if(Object.keys(ans).length<list.length)return;box.querySelectorAll('button').forEach(b=>b.disabled=true);
    const th=thinking();
    try{const data=await real({messages:HIST,approve:ans});if(!data){th.done();th.t.textContent='My brain went offline. Try again in a bit.';lock(false);return}await handle(data,th)}
    catch(e){th.done();th.t.innerHTML=md('Oy. '+e.message);lock(false)}};
  const set=(id,v)=>{ans[id]=v;const c=box.querySelector(`.ai-card[data-id="${CSS.escape(id)}"]`);c.classList.add(v?'yes':'no');c.querySelector('.ai-yn').innerHTML=v?'<span>Approved</span>':'<span>Nope</span>'};
  box.querySelectorAll('.ai-card').forEach(c=>{c.querySelector('.y').onclick=()=>{set(c.dataset.id,true);go()};c.querySelector('.n').onclick=()=>{set(c.dataset.id,false);go()}});
  const all=box.querySelector('.ai-all');if(all){all.querySelector('.y').onclick=()=>{list.forEach(p=>ans[p.id]===undefined&&set(p.id,true));all.remove();go()};all.querySelector('.n').onclick=()=>{list.forEach(p=>ans[p.id]===undefined&&set(p.id,false));all.remove();go()}}
}
async function ask(q){
  q=q.trim();if(!q||busy)return;lock(true);$('ai-hi').hidden=true;$('ai-q').value='';$('ai-q').style.height='';
  bubble('me',esc(q));const th=thinking();
  if(REAL){
    try{const data=await real({messages:[...HIST,{role:'user',content:q}]});if(data){await handle(data,th);return}}
    catch(e){th.done();th.t.innerHTML=md('Oy. '+e.message);lock(false);return}
  }
  // joke brain
  const [txt]=await Promise.all([answer(q),new Promise(r=>setTimeout(r,900+Math.random()*1400))]);
  th.done();await typeOut(th.t,txt);lock(false);
}
window.openBot=()=>{window.showView('bot');setTimeout(()=>$('ai-q').focus(),50)};
document.addEventListener('DOMContentLoaded',()=>{});
window.addEventListener('load',()=>{
  $('ai-mark').innerHTML=MARK;
  const sty=$('ai-sty'),paint=()=>{sty.style.setProperty('--p',(sty.value/3*100)+'%');document.querySelectorAll('.ai-stl span').forEach(x=>x.classList.toggle('on',x.dataset.s===sty.value));try{localStorage.setItem('nota-style',sty.value)}catch(e){}};
  try{const v=localStorage.getItem('nota-style');if(v!=null)sty.value=v}catch(e){}
  sty.oninput=paint;document.querySelectorAll('.ai-stl span').forEach(x=>x.onclick=()=>{sty.value=x.dataset.s;paint()});paint();
  $('ai-f').onsubmit=e=>{e.preventDefault();ask($('ai-q').value)};
  $('ai-q').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();ask($('ai-q').value)}};
  $('ai-q').oninput=()=>{const q=$('ai-q');q.style.height='auto';q.style.height=Math.min(180,q.scrollHeight)+'px'};
  document.querySelectorAll('[data-ai]').forEach(b=>b.onclick=()=>ask(b.dataset.ai));
  $('ai-new').onclick=()=>{if(busy)return;HIST=[];$('ai-log').innerHTML='';$('ai-hi').hidden=false;$('ai-q').focus()};
});
})();
