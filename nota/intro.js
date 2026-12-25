// NOTA v2 by MBWEBS: the must-watch intro. 10 screens for every admin who isn't the owner, before Nota opens the first time.
// Each screen has something to DO, and Next stays off until it's done. Everything in here is pretend: nothing touches the site.
// app.js calls INTRO.need() and INTRO.run() at login. Finished = nota_prefs.data.intro = {v, at}. Bump V to make everyone watch it again.
// Keep PERM honest: those things really have no Undo (subscribers and editors aren't in activity_log; deleting an issue wipes its files).
(()=>{
const V=1,esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const snd=k=>{try{NOTA.sound[k]()}catch(e){}};
const LS={get:()=>{try{return +localStorage.getItem('nota-intro')||0}catch(e){return 0}},set:v=>{try{localStorage.setItem('nota-intro',v)}catch(e){}}};

const ASK=[['How many people read the paper this week?','<b>42 people</b> this week, up from 19 the week before.'],['Who still has to send in a column?','<b>Two writers.</b> Want me to remind them?'],['Which issue had the column about snakes?','It came up in <b>five issues</b>. The newest one is #233.']];
const COST=[['4 quick questions on Lite',1,'<b>Lite is cheap.</b> That\'s 4 questions for about 1 credit.'],['1 hard question on Max',10,'<b>Max costs way more.</b> One big question can be about 10 credits.'],['1 new web page',18,'<b>Building things costs the most.</b> A page was about 18, and it can be more if it takes a few tries.']];
const MINE=[['Desk','Your home page: today\'s readers, weather, zmanim and what\'s coming up.'],['Days','Your calendar. It warns you if something lands on Shabbos or Yom Tov.'],['Jot and Do','Notes and to-dos. Mark one as shared and the other admins see it too.'],['People, Money and Later','Who you know, the paper\'s money, and links to read later.'],['Plugs and 24Six','Pick your sports teams, stocks and town, and play music.'],['Stats and Activity','Who reads the paper, and who changed what.']];
const LIVE=[['Sponsors','Hit Save and the ad is on the website right away. Moe doesn\'t have to OK it.'],
  ['Issues','Publish puts the paper on the website. A brand new issue <b>also sets up the email to every subscriber</b>, Friday at 8am.'],
  ['Writers and Inbox','Read columns, message writers, and answer people who wrote in.'],
  ['Settings','The words on the website, like the About page. Save is live too.']];
const PERM=[['An email that went out','You can\'t pull it back. It\'s already in everyone\'s inbox.'],
  ['Deleting an issue','Its pages are erased from the website. Always keep the PDF.'],
  ['Deleting a subscriber or an editor','They\'re off the list. Someone has to add them again by hand.'],
  ['Deleting a writer','Every column they sent in gets erased too. Use "Turn off" instead.'],
  ['Deleting your notes and to-dos','They\'re gone the second you delete them.'],
  ['What people already saw','You can undo a mistake on the website, but not the people who saw it.']];
const SORT=[['You sent the weekly email with a typo.',1,'It\'s in their inbox. No Undo.'],['You made the headline too big and hit Accept.',0,'Requests → open it → Undo.'],
  ['You deleted a subscriber.',1,'Deleting people has no Undo.'],['You saved the wrong ad.',0,'Activity → Undo, or just fix the ad.'],['You deleted an old issue.',1,'Its pages are erased. You\'d need the PDF to put it back.']];
const YES=['What I change is live for real readers.','Sent emails and deletes are permanent.','If I\'m not sure, I ask Moe first.'];

/* each screen: h = headline, p = a few words, do = what unlocks Next, paint(el, done) draws the part you try */
const S=[
{h:'Welcome to Nota.',p:'This is how you run Community Corner. First, 10 quick screens. You have to do every one, and then Nota opens.',next:'Let\'s go',
  paint(el,done){el.innerHTML='<div class="in-8">10</div>';done()}},
{h:'Just ask.',p:'Talk knows the whole paper: every issue, every column, all the numbers. Use <b>Lite</b> for most questions and <b>Max</b> for the hard ones.',do:'Tap a question to go on.',
  paint(el,done){el.innerHTML=ASK.map((a,i)=>`<button type="button" class="in-q" data-i="${i}">${a[0]}</button>`).join('')+'<div class="in-a" aria-live="polite"></div><small class="in-n">Pretend answers, just to show you.</small>';
    el.onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;snd('click');el.querySelectorAll('.in-q').forEach(x=>x.classList.toggle('on',x===b));el.querySelector('.in-a').innerHTML=ASK[b.dataset.i][1];done()}}},
{h:'Talking uses credits.',p:'<b>1 credit is 1 cent</b> of real AI cost, and you start with 400. Asking Nota anything uses them, even with a button that opens Talk for you. Everything else is free. Your number is always on the screen, and it turns red when you\'re running low.',do:'Spend some, run out, then hit Upgrade.',
  paint(el,done){let n=400,did=new Set();
    el.innerHTML=`<div class="in-cr"><b>400</b><em>credits</em></div><div class="in-g"><i></i></div><div class="in-sp">${COST.map((c,i)=>`<button type="button" class="in-t" data-c="${i}"><span><b>${c[0]}</b></span><em>about ${c[1]}</em></button>`).join('')}</div><button type="button" class="btn red" data-out hidden>Now use up the rest</button><div class="in-a" aria-live="polite"></div>`;
    const a=el.querySelector('.in-a'),show=()=>{el.querySelector('.in-cr b').textContent=n;const g=el.querySelector('.in-g i');g.style.width=n/4+'%';el.querySelector('.in-cr').classList.toggle('low',n<=100);g.classList.toggle('low',n<=100)};
    el.onclick=e=>{const c=e.target.closest('[data-c]'),o=e.target.closest('[data-out]'),u=e.target.closest('[data-up]');
      if(c){snd('click');n-=COST[c.dataset.c][1];if(n<0)n=0;did.add(c.dataset.c);show();a.innerHTML=COST[c.dataset.c][2];if(did.size===COST.length)el.querySelector('[data-out]').hidden=false}
      if(o){snd('stamp');n=0;show();o.hidden=true;el.querySelector('.in-sp').hidden=true;a.innerHTML='<b class="no">You\'re out.</b> Talk stops. Every other tab still works, and nothing gets deleted. <p><button type="button" class="btn btn-xl" data-up>Upgrade</button></p>'}
      if(u){snd('click');a.innerHTML='<div class="in-pk"><span><b>$5</b>500</span><span><b>$10</b>1,000</span><span><b>$20</b>2,000</span></div>Pick one and Moe gets an email. He sends you a Square invoice, and adds the credits after you pay. <b>No monthly charge.</b> (On the real screen, tapping one sends that email.)';done()}}}},
{h:'Nota asks first.',p:'Before Nota changes the paper\'s info, you get a Yes or No card. <b>Read it before you hit Yes.</b> Yes means you did it, not the robot.',do:'Answer the card to go on.',
  paint(el,done){el.innerHTML='<div class="in-card"><b>Change the deadline to Tuesday 9pm?</b><p>Every writer sees the new deadline.</p><div><button type="button" class="btn" data-a="1">Yes, do it</button><button type="button" class="btn alt" data-a="0">No</button></div></div><div class="in-a" aria-live="polite"></div>';
    el.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;snd('click');el.querySelector('.in-a').innerHTML=b.dataset.a==='1'?'<b>Changed.</b> For real, every writer would see it now.':'<b>Nothing changed.</b> No is always safe.';done()}}},
{h:'You can change the website.',p:'Tell Nota what you want. It makes a request with a preview. When you hit <b>Accept</b>, it\'s live in about a minute, and <b>nobody checks it after you.</b> Logins, the admin and Nota itself still need Moe.',do:'Look at After, then hit Accept.',
  paint(el,done){let seen=false;el.innerHTML='<div class="in-pv"><div class="pv-bar"><b>Preview</b><span class="seg"><button type="button" data-v="0" class="on">Before</button><button type="button" data-v="1">After</button></span></div><div class="in-site"><i>Community Corner</i><b>Read this week\'s paper</b><span></span><span></span></div></div><button type="button" class="btn btn-xl" data-ok disabled>Accept: put it live</button><div class="in-a" aria-live="polite"></div>';
    el.onclick=e=>{const v=e.target.closest('[data-v]'),ok=e.target.closest('[data-ok]');
      if(v){snd('click');const a=v.dataset.v==='1';v.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===v));el.querySelector('.in-site').classList.toggle('after',a);if(a&&!seen){seen=true;el.querySelector('[data-ok]').disabled=false}}
      if(ok){ok.disabled=true;snd('stamp');el.querySelector('.in-a').innerHTML='<b>Live.</b> Always check the preview first, on Desktop and Phone.';done()}}}},
{h:'Save means live.',p:'The paper itself is in the side menu. There\'s no practice mode in there. When you hit Save, readers see it.',do:'Open all four to go on.',
  paint(el,done){tapAll(el,LIVE,'',done)}},
{h:'The rest is for you.',p:'These tabs help you run your week. They don\'t change the website, so play around.',do:'Open all six to go on.',
  paint(el,done){tapAll(el,MINE,'',done)}},
{h:'Some things are permanent.',p:'<b>There is no Undo for these.</b> Not for you, and not for Moe. Stop and think before you do any of them.',do:'Tap all six so we know you read them.',red:true,
  paint(el,done){tapAll(el,PERM,'READ',done)}},
{h:'Permanent, or can you undo it?',p:'Website changes: <b>Requests → Undo</b>, as long as nobody changed that page after you. Ads, columns and website words: <b>Activity → Undo.</b>',do:'Get all five right to go on.',
  paint(el,done){let i=0;const draw=()=>{const q=SORT[i];el.innerHTML=q?`<div class="in-sc"><b>${i}</b><em>/${SORT.length}</em></div><div class="in-sq">${q[0]}</div><div class="in-two"><button type="button" class="btn red" data-s="1">Permanent</button><button type="button" class="btn" data-s="0">Can undo</button></div><div class="in-a" aria-live="polite"></div>`:`<div class="in-sc"><b>${SORT.length}</b><em>/${SORT.length}</em></div><div class="in-sq">You got it.</div>`;if(!q)done()};
    el.onclick=e=>{const b=e.target.closest('[data-s]');if(!b||b.disabled)return;const q=SORT[i],a=el.querySelector('.in-a');
      if(+b.dataset.s!==q[1]){snd('click');a.innerHTML=`<b class="no">Nope.</b> ${q[2]} Try again.`;return}
      snd('stamp');el.querySelectorAll('[data-s]').forEach(x=>x.disabled=true);a.innerHTML=`<b>Right.</b> ${q[2]} <button type="button" class="btn alt sm" data-n>${i<SORT.length-1?'Next one':'Finish'}</button>`;const n=a.querySelector('[data-n]');n.onclick=ev=>{ev.stopPropagation();i++;draw()};n.focus({preventScroll:true})};draw()}},
{h:'Last thing.',p:'Moe can read your chats with Nota and what it remembers about you. Most changes also show up in Activity with your name on them.',do:'Check all three to open Nota.',next:'Open Nota',
  paint(el,done){el.innerHTML=YES.map((t,i)=>`<label class="in-y"><input type="checkbox" data-y="${i}"><span>${t}</span></label>`).join('');
    el.onchange=()=>{snd('click');done([...el.querySelectorAll('input')].every(x=>x.checked))}}},
];
function tapAll(el,L,stamp,done){
  const did=new Set();
  el.innerHTML=L.map(([t],i)=>`<button type="button" class="in-t" data-i="${i}" aria-expanded="false"><span><b>${t}</b><small hidden></small></span><em>${stamp?'Tap':'Open'}</em></button>`).join('');
  el.onclick=e=>{const b=e.target.closest('[data-i]');if(!b||did.has(b.dataset.i))return;did.add(b.dataset.i);b.classList.add('did');b.setAttribute('aria-expanded','true');
    const s=b.querySelector('small');s.innerHTML=L[b.dataset.i][1];s.hidden=false;const m=b.querySelector('em');stamp?m.textContent=stamp:m.remove();snd(stamp?'stamp':'click');if(did.size===L.length)done()};
}

const need=()=>{const A=window.NA;if(A.me.owner)return false;if(A.preview)return !sessionStorage.getItem('intro-skip');return !(A.prefs.intro&&A.prefs.intro.v>=V)};
/* mode 'must' = can't leave until it's finished. mode 'again' = watching it again from Plugs, with a Close button. */
function run(mode='must'){return new Promise(res=>{
  const A=window.NA,must=mode==='must',app=document.getElementById('app'),keep=must&&!A.preview;
  app.hidden=true;let i=keep?Math.min(LS.get(),S.length-1):0;const seen=new Set([...Array(i).keys()]);
  const root=document.createElement('div');root.id='intro';document.body.append(root);
  const end=()=>{root.remove();app.hidden=false;scrollTo(0,0);res()};
  function draw(){
    const s=S[i],last=i===S.length-1;root.className='in'+(s.red?' red':'');
    root.innerHTML=`<div class="in-top"><span class="mk">${NOTA.mark}</span><div class="in-bar" role="img" aria-label="Screen ${i+1} of ${S.length}">${S.map((x,k)=>`<i class="${k<i?'d':k===i?'o':''}"></i>`).join('')}</div>${A.preview&&must?'<button type="button" class="btn alt sm" data-x="skip">Skip (only you see this)</button>':''}${must?'':'<button type="button" class="btn alt sm" data-x="close">Close</button>'}</div>
      <div class="in-m"><div class="in-l"><div class="in-k">${i+1}<em>/${S.length}</em></div><h1 tabindex="-1">${s.h}</h1><p>${s.p}</p></div><div class="in-r"></div></div>
      <div class="in-f">${i?'<button type="button" class="btn alt" data-x="back">Back</button>':''}<span class="in-do" aria-live="polite">${s.do||''}</span><button type="button" class="btn btn-xl" data-x="next" disabled>${s.next||'Next'}</button></div>`;
    const nx=root.querySelector('[data-x="next"]'),hint=root.querySelector('.in-do');
    const done=(ok=true)=>{nx.disabled=!ok;hint.textContent=ok?'':s.do||'';if(ok&&!last)seen.add(i)};
    s.paint(root.querySelector('.in-r'),done);if(seen.has(i))done();
    scrollTo(0,0);root.querySelector('h1').focus({preventScroll:true});
  }
  async function finish(btn){
    if(!must)return end();
    if(A.preview){sessionStorage.setItem('intro-skip',1);NOTA.confetti&&NOTA.confetti(['#C6F432','#F5F7FA']);return end()}
    btn.disabled=true;btn.textContent='Opening…';
    try{   // read the newest prefs first, so this never writes over something saved on another device
      const r=await window.CC_SB.from('nota_prefs').select('data').eq('who',A.me.email).maybeSingle();if(r.error)throw r.error;
      const data={...((r.data||{}).data||{}),intro:{v:V,at:new Date().toISOString()}};
      const w=await window.CC_SB.from('nota_prefs').upsert({who:A.me.email,data});if(w.error)throw w.error;
      A.prefs=data;LS.set(0);NOTA.confetti&&NOTA.confetti(['#C6F432','#F5F7FA']);snd('stamp');end();
    }catch(e){btn.disabled=false;btn.textContent='Try again';root.querySelector('.in-do').textContent='Couldn\'t save that. Check your internet and try again.'}
  }
  root.addEventListener('click',e=>{const b=e.target.closest('[data-x]');if(!b||b.disabled)return;const k=b.dataset.x;snd('click');
    if(k==='close')return end();if(k==='skip'){sessionStorage.setItem('intro-skip',1);return end()}
    if(k==='back'){i--;return draw()}
    if(i===S.length-1)return finish(b);
    i++;if(keep)LS.set(Math.max(LS.get(),i));draw()});
  draw();
})}
window.INTRO={need,run};
})();
