/* The Menu button on phones and tablets: closes on a pick, a tap outside, or Escape. Same as the main site. */
(()=>{
  const m=document.getElementById('menu'),b=document.getElementById('menubtn');if(!m||!b)return;
  const open=on=>{m.classList.toggle('open',on);b.setAttribute('aria-expanded',on);b.textContent=on?'Close':'Menu'};
  b.onclick=()=>open(!m.classList.contains('open'));
  m.addEventListener('click',e=>{if(e.target.closest('a'))open(false)});
  addEventListener('click',e=>{if(!e.target.closest('.head'))open(false)});
  addEventListener('keydown',e=>{if(e.key==='Escape'&&m.classList.contains('open')){open(false);b.focus()}});
})();
/* Counts the visit the same private way the main site does (no cookies, no names). Staff browsers don't count. */
(()=>{
  const C=window.CC_CONFIG||{},page=document.currentScript.dataset.page;
  try{if(localStorage.getItem('cc_staff'))return}catch(e){}
  if(!C.supabaseUrl||navigator.webdriver||/^(localhost|127\.)/.test(location.hostname)||location.protocol==='about:')return;
  let v='';try{v=localStorage.getItem('cc_vid')||'';if(!v){v=Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('cc_vid',v)}}catch(e){return}
  let r='';try{const h=new URL(document.referrer).hostname;if(h!==location.hostname)r=h.replace(/^www\./,'')}catch(e){}
  fetch(C.supabaseUrl+'/rest/v1/rpc/page_note',{method:'POST',keepalive:true,headers:{apikey:C.supabaseKey,Authorization:'Bearer '+C.supabaseKey,'Content-Type':'application/json'},body:JSON.stringify({e:'view',p:page,r,v,m:/Mobi|Android|iPhone/i.test(navigator.userAgent)})}).catch(()=>{});
})();
/* The same bottom of the page as the main site, so every page links to the rest. */
(()=>{
  const f=document.querySelector('footer'),s=document.querySelector('script[src*="pages/page.js"]');if(!f||!s)return;
  const up=new URL('..',s.src).href,a=(h,t)=>`<a href="${up+h}">${t}</a>`,d=document.createElement('div');d.className='fr-foot';
  d.innerHTML=`<div class="wrap"><div><img src="${up}img/cc-logo.webp" alt="The Community Corner" width="688" height="286" loading="lazy"><p>The weekly paper for Pomona, Monsey, Wesley Hills and Montebello.</p></div>
    <div><h4>Read</h4>${a('#past','Past issues')}${a('#columns','Columns')}${a('read/','Columns in plain words')}${a('#fun','Fun stuff')}${a('#zmanim','Shabbos times')}</div>
    <div><h4>Take part</h4>${a('#submit','Write a column')}${a('#advertise','Advertise')}${a('#subscribe','Subscribe')}</div>
    <div><h4>The paper</h4>${a('#about','About')}${a('#sponsors','Sponsors')}${a('faq/','Questions')}${a('#contact','Contact')}</div></div>`;
  f.before(d);
})();
