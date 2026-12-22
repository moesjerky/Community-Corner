/* NOTA v2: Cmd+K search over everything (your stuff, the paper, old chats, Google) + Voice mode (keeps talking back and forth). */
(()=>{
const A=window.NA,{$,esc,sb}=A;
const like=q=>`%${q.replace(/[%_,()]/g,' ')}%`;
const ask=q=>{A.go('talk',true);NOTA.newChat();NOTA.ask(q)};
const adminLink=v=>`../admin/#${v}`;

/* ================= Cmd+K ================= */
let box=null,sel=0,items=[],timer=0,run=0;
function open(){
  if(box)return box.querySelector('input').focus();
  box=document.createElement('div');box.className='k-search';
  box.innerHTML=`<div class="k-in"><input placeholder="Search everything: notes, tasks, people, mail, the paper…" aria-label="Search everything"><div class="k-hint mono">Enter to open · Tab to ask Nota · Esc to close</div><div class="k-res"></div></div>`;
  document.body.append(box);const inp=box.querySelector('input');inp.focus();
  box.onclick=e=>{if(e.target===box)close()};
  inp.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>find(inp.value.trim()),220)};
  inp.onkeydown=e=>{
    if(e.key==='Escape')close();
    else if(e.key==='Tab'){e.preventDefault();const q=inp.value.trim();if(q){close();ask(q)}}
    else if(e.key==='ArrowDown'){e.preventDefault();mark(sel+1)}
    else if(e.key==='ArrowUp'){e.preventDefault();mark(sel-1)}
    else if(e.key==='Enter'){e.preventDefault();if(items[sel]){const it=items[sel];close();it.go()}}
  };
  find('');
}
function close(){if(box){box.remove();box=null}}
function mark(i){const r=box.querySelectorAll('.k-it');if(!r.length)return;sel=(i+r.length)%r.length;r.forEach((x,k)=>x.classList.toggle('on',k===sel));r[sel].scrollIntoView({block:'nearest'})}
const KT={note:['Jot','jot'],task:['Do','do'],contact:['People','people'],link:['Later','later'],money:['Money','money'],event:['Days','days']};
async function find(q){
  const me=++run,res=box&&box.querySelector('.k-res');if(!res)return;
  if(!q){res.innerHTML='<div class="k-empty">Type to search everything. Press <b>Tab</b> to ask Nota instead.</div>';items=[];return}
  const n=parseInt(q.replace('#',''),10),L=like(q);
  const gmail=(async()=>{try{const s=await A.googleStatus();if(!s.length)return [];return (await A.backend('gmail_list',{q,max:5})).messages||[]}catch(e){return []}})();
  const [mine,chats,is,ws,ps,ss,ib,gm]=await Promise.all([
    sb.from('nota_items').select('id,kind,title,body,due,data').or(`title.ilike.${L},body.ilike.${L}`).order('updated_at',{ascending:false}).limit(12),
    sb.from('nota_chats').select('id,title,updated_at').ilike('title',L).order('updated_at',{ascending:false}).limit(5),
    isNaN(n)?sb.from('issues').select('num,title,date').ilike('title',L).order('num',{ascending:false}).limit(5):sb.from('issues').select('num,title,date').eq('num',n).limit(1),
    sb.from('writers').select('id,name,col').or(`name.ilike.${L},col.ilike.${L}`).limit(5),
    sb.from('writer_posts').select('id,writer_id,issue,title,body,final').or(`body.ilike.${L},final.ilike.${L},title.ilike.${L}`).order('created_at',{ascending:false}).limit(6),
    sb.from('subscribers').select('email,name').or(`email.ilike.${L},name.ilike.${L}`).limit(5),
    sb.from('submissions').select('id,name,kind,message').or(`name.ilike.${L},message.ilike.${L}`).order('created_at',{ascending:false}).limit(4),gmail]);
  if(me!==run||!box)return;
  const snip=t=>{t=String(t||'');const i=t.toLowerCase().indexOf(q.toLowerCase());if(i<0)return esc(t.slice(0,90));const a=Math.max(0,i-40);return (a?'…':'')+esc(t.slice(a,i))+'<mark>'+esc(t.slice(i,i+q.length))+'</mark>'+esc(t.slice(i+q.length,i+q.length+60))+'…'};
  items=[];const groups=[];
  const add=(label,list)=>{if(list.length)groups.push(`<div class="k-g">${label}</div>`+list.map(x=>{items.push(x);return `<button type="button" class="k-it" data-i="${items.length-1}"><b>${x.t}</b><span>${x.s}</span></button>`}).join(''))};
  add('Your stuff',(mine.data||[]).map(x=>({t:`${KT[x.kind][0]} · ${esc(x.title||'Untitled')}`,s:snip(x.body||x.data.url||x.data.email||'')+(x.due?' · '+esc(A.when(x.due)):''),go:()=>A.go(KT[x.kind][1])})));
  add('Mail',gm.map(m=>({t:`${esc(m.from)} · ${esc(m.subject||'')}`,s:esc(m.snippet),go:()=>A.go('mail')})));
  add('Chats',(chats.data||[]).map(c=>({t:esc(c.title),s:new Date(c.updated_at).toLocaleDateString('en-US',{month:'short',day:'numeric'}),go:()=>{A.go('talk',true);NOTA.openChat(c.id)}})));
  add('Issues',(is.data||[]).map(i=>({t:`#${i.num} ${esc(i.title||'')}`,s:esc(i.date||''),go:()=>open2(adminLink('list'))})));
  add('Writers',(ws.data||[]).map(w=>({t:esc(w.name),s:esc(w.col||''),go:()=>open2(adminLink('writers'))})));
  add('Inside columns',(ps.data||[]).map(p=>({t:`#${p.issue}${p.title?' · '+esc(p.title):''}`,s:snip(p.final||p.body),go:()=>open2(adminLink('writers'))})));
  add('Subscribers',(ss.data||[]).map(x=>({t:esc(x.name||x.email),s:esc(x.email),go:()=>open2(adminLink('subs'))})));
  add('Inbox',(ib.data||[]).map(x=>({t:`${esc(x.name)} · ${esc(x.kind)}`,s:snip(x.message),go:()=>open2(adminLink('inbox'))})));
  items.push({go:()=>ask(q)});
  groups.push(`<div class="k-g">Nota</div><button type="button" class="k-it nota" data-i="${items.length-1}"><b>Ask Nota: "${esc(q)}"</b><span class="mono">Tab</span></button>`);
  res.innerHTML=groups.join('');
  res.querySelectorAll('.k-it').forEach(b=>{b.onclick=()=>{const it=items[+b.dataset.i];close();it.go()};b.onmouseenter=()=>mark(+b.dataset.i)});
  sel=0;mark(0);
}
const open2=u=>window.open(u,'_blank');
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!$('app').hidden){e.preventDefault();box?close():open()}});
$('k-open').onclick=open;

/* ================= Voice mode: talk back and forth until you stop ================= */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let vm=null,rec=null,live=false;
function vOpen(){
  if(!SR){A.toast('Voice mode works in Chrome.');return}
  vm=document.createElement('div');vm.className='vm';
  vm.innerHTML=`<div class="orb">${NOTA.mark}</div><p id="vm-t">Listening…</p><small id="vm-s">Talk to Nota. It answers out loud, then listens again. Say "stop" or press Esc to end.</small><button type="button" id="vm-x">End voice mode</button>`;
  document.body.append(vm);live=true;vm.querySelector('#vm-x').onclick=vClose;addEventListener('keydown',vKey);
  A.go('talk',true);NOTA.newChat();listen();
}
function vKey(e){if(e.key==='Escape')vClose()}
function vClose(){live=false;try{rec&&rec.abort()}catch(e){}try{speechSynthesis.cancel()}catch(e){}if(vm){vm.remove();vm=null}removeEventListener('keydown',vKey)}
function state(s,t){if(!vm)return;vm.className='vm '+s;if(t!=null)vm.querySelector('#vm-t').textContent=t}
function listen(){
  if(!live)return;state('listen','Listening…');
  rec=new SR();rec.lang='en-US';rec.interimResults=true;rec.continuous=false;let said='';
  rec.onresult=e=>{said=[...e.results].map(r=>r[0].transcript).join(' ');state('listen',said)};
  rec.onerror=()=>{};
  rec.onend=async()=>{if(!live)return;const q=said.trim();if(!q){setTimeout(listen,300);return}
    if(/^(stop|end|bye|goodbye|that's it|thats it)\b/i.test(q)){NOTA.speak('Talk soon.',true);vClose();return}
    state('think','Thinking…');
    const before=document.querySelectorAll('#ai-log .ai-m.bot').length;
    await NOTA.ask(q);
    // wait for the answer bubble to finish typing, then read it out
    const wait=async()=>{for(let i=0;i<120;i++){const b=document.querySelectorAll('#ai-log .ai-m.bot');if(b.length>before&&!document.querySelector('#ai-log .draw')){await new Promise(r=>setTimeout(r,500));return b[b.length-1]}await new Promise(r=>setTimeout(r,500))}return null};
    const b=await wait();if(!live)return;
    const txt=b?b.querySelector('.ai-t').innerText.replace(/\n+/g,'. ').slice(0,900):'Sorry, I lost that one.';
    state('talk',txt.length>160?txt.slice(0,157)+'…':txt);
    try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(txt);u.rate=1.05;u.onend=()=>setTimeout(listen,250);u.onerror=()=>setTimeout(listen,250);speechSynthesis.speak(u)}catch(e){setTimeout(listen,400)}};
  try{rec.start()}catch(e){setTimeout(listen,500)}
}
$('vm-open').onclick=vOpen;
A.voiceMode=vOpen;
})();
