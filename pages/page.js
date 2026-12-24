/* Counts the visit the same private way the main site does (no cookies, no names). Staff browsers don't count. */
(()=>{
  const C=window.CC_CONFIG||{},page=document.currentScript.dataset.page;
  try{if(localStorage.getItem('cc_staff'))return}catch(e){}
  if(!C.supabaseUrl||navigator.webdriver||/^(localhost|127\.)/.test(location.hostname)||location.protocol==='about:')return;
  let v='';try{v=localStorage.getItem('cc_vid')||'';if(!v){v=Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('cc_vid',v)}}catch(e){return}
  let r='';try{const h=new URL(document.referrer).hostname;if(h!==location.hostname)r=h.replace(/^www\./,'')}catch(e){}
  fetch(C.supabaseUrl+'/rest/v1/rpc/page_note',{method:'POST',keepalive:true,headers:{apikey:C.supabaseKey,Authorization:'Bearer '+C.supabaseKey,'Content-Type':'application/json'},body:JSON.stringify({e:'view',p:page,r,v,m:/Mobi|Android|iPhone/i.test(navigator.userAgent)})}).catch(()=>{});
})();
