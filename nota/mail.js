/* NOTA v2: Google (connect, status) and the Mail tab. The Google work happens in the "nota" robot (supabase/functions/nota). */
(()=>{
const A=window.NA,{$,esc,sb}=A;
let GS=null;
A.googleStatus=async(fresh)=>{if(GS&&!fresh)return GS;const {data,error}=await sb.rpc('nota_google_status');if(error)throw error;GS=data||[];
  const bad=GS.filter(g=>!g.ok);$('g-banner').hidden=!bad.length;if(bad.length)$('g-banner-t').textContent=`Google disconnected (${bad.map(g=>g.email).join(', ')}). Reconnect to keep Mail and Days in sync.`;return GS};
A.googleConnect=async()=>{try{const r=await A.backend('google_start',{back:location.origin+location.pathname+'#plugs'});if(r.url)location.href=r.url;else A.toast(r.error||'Google is not set up yet')}catch(e){A.toast(e.message)}};
$('g-banner-b').onclick=()=>A.googleConnect();
const gerr=e=>{if(/reconnect|invalid_grant|expired/i.test(e.message||'')){A.googleStatus(true).catch(()=>{})}throw e};
A.googleEvents=async(t0,t1)=>{const s=await A.googleStatus();if(!s.length||!A.plugOn('google'))return [];
  const r=await A.backend('cal_events',{from:t0.toISOString(),to:t1.toISOString()}).catch(gerr);return r.events||[]};
A.mailSummary=async()=>{const r=await A.backend('gmail_list',{q:'in:inbox',max:15}).catch(gerr);const m=r.messages||[];return {unread:m.filter(x=>x.unread).length,top:m.filter(x=>x.unread),all:m}};
// back from Google sign-in: ?google=ok / ?google=error
addEventListener('nota-ready',()=>{const p=new URLSearchParams(location.search);const g=p.get('google');if(!g)return;history.replaceState(null,'',location.pathname+location.hash);
  GS=null;A.googleStatus(true).catch(()=>{});A.toast(g==='ok'?'Google connected':'Google said no: '+(p.get('why')||'try again'));if(g==='ok')window.NOTA&&NOTA.confetti(['#C6F432','#F5F7FA'])});

let MQ='in:inbox',MSG=[];
A.render.mail=async el=>{
  el.innerHTML=`<div class="ph"><div><h1>Mail</h1><p>Your Gmail. Say <b>"do my emails"</b> and Nota sorts it and drafts replies. It never sends without your Yes.</p></div><div class="tools"><button type="button" class="btn" id="m-do">Do my emails</button></div></div><div id="m-b"><div class="ai-sh">Loading</div></div>`;
  $('m-do').onclick=()=>{A.go('talk',true);NOTA.newChat();NOTA.ask('Do my emails: go through my inbox, sort what matters, and draft replies for the ones that need one.')};
  let s=[];try{s=await A.googleStatus(true)}catch(e){}
  if(!s.length&&!await A.hasMail()){$('m-do').hidden=true;$('m-b').innerHTML='<p class="empty">Mail isn\'t on yet. Moe has to connect Nota to Google first, then you can link your Gmail here.</p>';return}
  if(!s.length){$('m-b').innerHTML=`<p class="empty">Gmail isn't connected yet. Go to <b>Plugs</b> → Google → Connect.</p><button type="button" class="btn" id="m-plug">Open Plugs</button>`;$('m-plug').onclick=()=>A.go('plugs');return}
  $('m-b').innerHTML=`<div class="chips" id="m-ch">${[['in:inbox','Inbox'],['is:unread in:inbox','Unread'],['is:starred','Starred'],['in:sent','Sent'],['in:drafts','Drafts']].map(c=>`<button type="button" data-q="${c[0]}" class="${MQ===c[0]?'on':''}">${c[1]}</button>`).join('')}</div>
    <form class="addbar" id="m-sf"><input id="m-s" placeholder="Search Gmail (same as Gmail's search box)" autocomplete="off"><button class="btn alt">Search</button></form><div id="m-l"><div class="ai-sh">Loading</div></div>`;
  $('m-ch').onclick=e=>{const b=e.target.closest('[data-q]');if(!b)return;MQ=b.dataset.q;A.render.mail(el)};
  $('m-sf').onsubmit=e=>{e.preventDefault();MQ=$('m-s').value.trim()||'in:inbox';drawList()};
  drawList();
};
async function drawList(){
  try{const r=await A.backend('gmail_list',{q:MQ,max:40});MSG=r.messages||[]}catch(e){$('m-l').innerHTML=`<p class="empty">${esc(e.message)}</p>`;return}
  const un=MSG.filter(x=>x.unread).length;$('mail-n').hidden=!un;$('mail-n').textContent=un;
  $('m-l').innerHTML=MSG.map((m,i)=>`<div class="mrow${m.unread?' unread':''}" data-i="${i}"><b>${esc(m.from)}</b><span>${esc(m.subject||'(no subject)')} <em>· ${esc(m.snippet)}</em></span><small>${esc(A.when(m.date))}</small></div>`).join('')||'<p class="empty">Nothing here.</p>';
  $('m-l').onclick=e=>{const r=e.target.closest('[data-i]');if(r)openMsg(MSG[+r.dataset.i])};
}
async function openMsg(m){
  const s=document.createElement('div');s.className='ed';
  s.innerHTML=`<div class="ed-in" style="width:min(860px,100%)"><div class="ed-top"><b style="font:400 22px var(--display)">${esc(m.subject||'(no subject)')}</b><span class="sp"></span><button type="button" class="btn alt sm" data-a="x">Close</button></div><div class="ed-body"><div class="ai-sh">Opening</div></div></div>`;
  document.body.append(s);s.onclick=e=>{if(e.target===s||e.target.closest('[data-a="x"]'))s.remove()};
  try{const r=await A.backend('gmail_read',{id:m.id,account:m.account});
    s.querySelector('.ed-body').innerHTML=`<div style="color:var(--mut);font-size:13px">From <b style="color:var(--text)">${esc(r.from)}</b> · ${esc(A.when(r.date))}${r.to?` · to ${esc(r.to)}`:''}</div>
      <div style="white-space:pre-wrap;line-height:1.6;max-height:52vh;overflow:auto;border-top:1px solid var(--line);padding-top:12px">${esc(r.text||r.snippet||'')}</div>
      <div class="qb"><button type="button" data-n="reply">Nota: draft a reply</button><button type="button" data-n="sum">Sum it up</button><button type="button" data-n="task">Make it a task</button><button type="button" data-n="event">Add to Days</button></div>`;
    s.querySelector('.qb').onclick=e=>{const b=e.target.closest('[data-n]');if(!b)return;const k=b.dataset.n;s.remove();A.go('talk',true);NOTA.newChat();
      const ref=`the email "${m.subject}" from ${m.from} (gmail id ${m.id}${m.account?', account '+m.account:''})`;
      NOTA.ask({reply:`Draft a reply to ${ref}. Show me the draft and ask before sending.`,sum:`Sum up ${ref} in 3 short bullets.`,task:`Make a task from ${ref} with the right due date.`,event:`Add ${ref} to my calendar if it has a date/time in it.`}[k])};
  }catch(e){s.querySelector('.ed-body').innerHTML=`<p class="empty">${esc(e.message)}</p>`}
}
})();
