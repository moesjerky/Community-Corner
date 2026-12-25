/* NOTA v2 by MBWEBS: Activity tab. Every change to the paper's data (who, what, when) with Undo.
   Same list as the old admin's clock button. The robots' own bookkeeping is left out: undoing that would only confuse them. */
(()=>{
const A=window.NA,{$,esc,sb}=A;
const NAMES={issues:'issue',writers:'writer',writer_posts:'column',settings:'setting',submissions:'message'};
const HIDE=/^(id|created_at|seen_at|updated_at|notified_at|welcomed_at|last_event|last_at|last_id|emailed_at|pin|pin_hash|token)$/;
const BOOK=/^(notify_state|writers_state|writers_guard|writers_pin|nota_.*)$/;
const SET={site:'the website text',zchus:"the Z'chus bar",sponsors:'the sponsors',noface:'the columns with no caricature',writers_due:'the deadline'};
const COL={final:'the edited version',body:'the text',title:'the title',byline:'the byline',done:'done',published:'live on the site',date:'the date',fun:'Fun Stuff',columns:'the columns',sponsors:'the sponsors',active:'active',col:'the column',name:'the name',email:'the email',final_photo:'the photo',value:'what it says'};
let F='all',WR={};
const nm=e=>!e?'':e.toLowerCase()===A.me.email?'You':e.split('@')[0].replace(/^./,c=>c.toUpperCase());
const by=a=>a.via==='nota'?`Nota, for ${(nm(a.who)||'someone').replace(/^You$/,'you')}`:a.via==='robot'||!a.who?'Robot':nm(a.who);
const changed=a=>Object.keys(a.after||{}).filter(k=>!HIDE.test(k)&&JSON.stringify((a.after||{})[k])!==JSON.stringify((a.before||{})[k]));
function what(a){
  const r=a.after||a.before||{},w=WR[r.writer_id];
  if(a.tbl==='settings'){const m=String(a.row_id).match(/^layout_(\d+)$/);return `${a.op==='INSERT'?'Set':a.op==='DELETE'?'Cleared':'Changed'} ${m?'the layout of #'+m[1]:SET[a.row_id]||'the setting "'+a.row_id+'"'}`}
  const name=a.tbl==='issues'?'issue #'+a.row_id:a.tbl==='writer_posts'?`${w?w.col||w.name:'a column'} for #${r.issue||'?'}`:a.tbl==='writers'?`writer ${r.name||''}${r.col?' ('+r.col+')':''}`:a.tbl==='submissions'?`the message from ${r.name||'someone'}`:(NAMES[a.tbl]||a.tbl)+' '+(r.name||a.row_id);
  return (a.op==='INSERT'?'Added ':a.op==='DELETE'?'Deleted ':'Changed ')+name;
}
const val=v=>{if(v===null||v===undefined||v==='')return 'empty';if(v===true)return 'yes';if(v===false)return 'no';const s=typeof v==='string'?v:JSON.stringify(v);return s.length>160?s.slice(0,160)+'…':s};
A.render.activity=async el=>{
  el.innerHTML=`<div class="ph"><div><h1>Activity</h1><p>Who changed what on the paper, newest first. Undo puts the old version back.</p></div></div>
    <div class="chips" id="ac-f">${[['all','Everything'],['people','People'],['nota','Nota'],['robot','Robots']].map(c=>`<button type="button" data-f="${c[0]}" class="${F===c[0]?'on':''}">${c[1]}</button>`).join('')}</div><div id="ac-l"><div class="ai-sh">Loading</div></div>`;
  $('ac-f').onclick=e=>{const b=e.target.closest('[data-f]');if(!b)return;F=b.dataset.f;A.click();$('ac-f').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));draw()};
  draw();
};
async function draw(){
  const [log,ws]=await Promise.all([sb.from('activity_log').select('*').order('at',{ascending:false}).limit(200),sb.from('writers').select('id,name,col')]);
  const box=$('ac-l');if(!box)return;
  if(log.error){box.innerHTML=`<p class="empty">Couldn't load it. ${esc(log.error.message)}</p>`;return}
  WR=Object.fromEntries((ws.data||[]).map(w=>[w.id,w]));
  const isRobot=a=>a.via==='robot'||!a.who;
  const L=(log.data||[]).filter(a=>!(a.tbl==='settings'&&BOOK.test(a.row_id))&&(a.op!=='UPDATE'||changed(a).length))
    .filter(a=>F==='all'||(F==='nota'?a.via==='nota':F==='robot'?isRobot(a):a.via!=='nota'&&!isRobot(a)));
  let day='';
  box.innerHTML=L.map(a=>{const d=new Date(a.at).toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'}),head=d!==day?`<div class="sec">${esc(day=d)}</div>`:'',ch=a.op==='UPDATE'?changed(a):[];
    return head+`<div class="row ac${a.undone_at?' off':''}" data-id="${a.id}"><div class="main"><b>${esc(what(a))}</b><span>${esc([by(a),A.time(a.at),ch.map(k=>COL[k]||k.replace(/_/g,' ')).join(', ')].filter(Boolean).join(' · '))}</span></div>
      ${a.undone_at?`<span class="tag">Undone${a.undone_by?' by '+esc(nm(a.undone_by)):''}</span>`:a.via==='undo'?'<span class="tag">Undo</span>':''}${ch.length?'<button type="button" class="x" data-w>What changed</button>':''}${!a.undone_at&&a.via!=='undo'?'<button type="button" class="btn alt sm" data-u>Undo</button>':''}</div>`}).join('')||'<p class="empty">Nothing here yet.</p>';
  box.onclick=async e=>{const row=e.target.closest('[data-id]');if(!row)return;const a=L.find(x=>x.id==row.dataset.id);
    if(e.target.closest('[data-w]')){const o=row.nextElementSibling;if(o&&o.classList.contains('ac-d')){o.remove();return}
      row.insertAdjacentHTML('afterend',`<div class="ac-d">${changed(a).map(k=>`<p><b>${esc(COL[k]||k.replace(/_/g,' '))}</b><span class="was">${esc(val((a.before||{})[k]))}</span><span>${esc(val((a.after||{})[k]))}</span></p>`).join('')}</div>`);return}
    const u=e.target.closest('[data-u]');if(!u)return;
    if(!u.dataset.arm){u.dataset.arm=1;u.textContent='Sure? Undo it';setTimeout(()=>{if(u.isConnected&&!u.disabled){delete u.dataset.arm;u.textContent='Undo'}},4000);return}
    u.disabled=true;u.textContent='Undoing…';const {data,error}=await sb.rpc('undo_activity',{aid:a.id});
    if(error){A.toast('Undo failed: '+error.message);u.disabled=false;delete u.dataset.arm;u.textContent='Undo';return}
    if(data==='Undone')A.stamp(row,'UNDONE');else A.toast(data);setTimeout(draw,1100)};
}
})();
