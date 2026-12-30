// The clean front page. Uses the same issues, columns and puzzle the rest of the site already loads.
(function(){
  const main=document.querySelector('main.wrap'),home=$('v-home');
  const times=document.createElement('div');times.className='fr-times';times.innerHTML='<div class="wrap"></div>';
  times.firstChild.append($('shabbos'));main.before(times);
  const front=document.createElement('div');front.className='front';home.prepend(front);
  const two=document.createElement('div');two.className='fr-two';front.after(two);
  const help=document.createElement('div');help.className='fr-help';
  home.append(help);help.append(home.querySelector('.sendbox'));
  const cta=main.querySelector('.cta'),ctaSpot=document.createComment('');cta.after(ctaSpot);
  home.insertBefore($('recent'),help);home.insertBefore($('hq-form'),help);
  const foot=document.createElement('div');foot.className='fr-foot';
  foot.innerHTML='<div class="wrap"><div><img src="img/cc-logo.webp" alt="The Community Corner" width="688" height="286"><p>The weekly paper for Pomona, Monsey, Wesley Hills and Montebello.</p></div>'
    +'<div><h4>Read</h4><a href="#past">Past issues</a><a href="#columns">Columns</a><a href="read/">Columns in plain words</a><a href="#fun">Fun stuff</a><a href="#zmanim">Shabbos times</a></div>'
    +'<div><h4>Take part</h4><a href="#submit">Write a column</a><a href="#advertise">Advertise</a><a href="#subscribe">Subscribe</a></div>'
    +'<div><h4>The paper</h4><a href="#about">About</a><a href="#sponsors">Sponsors</a><a href="faq/">Questions</a><a href="#contact">Contact</a></div></div>';
  document.querySelector('footer').before(foot);

  function draw(){
    const L=issues[0];if(!L)return;
    const cols=(COLS||[]).filter(e=>e.num===L.num);
    front.innerHTML=`<a class="fr-cover" href="#${L.num}" aria-label="Read issue ${L.num}"><img src="${F(L,'cover.jpg')}" alt="Cover of issue ${L.num}"></a>
      <div class="fr-side"><div class="fr-top"><p class="fr-date">Issue ${L.num}, ${fmt(L.date)}</p><h1>${esc(L.title||$('hero-title').textContent)}</h1>
      <div class="fr-btns"><a class="btn go" href="#${L.num}">Read this issue</a>${dl(L)}${shareBtn(L)}</div></div>
      ${cols.length?`<div class="fr-in"><h2>In this issue</h2><ul class="fr-list">${cols.slice(0,10).map(c=>`<li><a href="#c-${c.slug}-${L.num}"><b>${esc(c.col)}</b><span>${c.by?'By '+esc(c.by):'&nbsp;'}</span></a></li>`).join('')}</ul></div>`:''}</div>`;
    const f=FUNDATA&&FUNDATA.f,wi=FUNDATA&&issues.find(i=>i.num===FUNDATA.num);let h='';
    if(f&&f.parsha&&f.parsha.question)h+=`<a href="#fun"><small>Parsha Question</small><b>${esc(f.parsha.question.replace(/^Q\.?\s*/,''))}</b><p>The answer is in the next issue. <u>See more questions</u></p></a>`;
    if(f&&f.wordsearch&&wi){const p=f.wordsearch.pic||{page:2,box:[.53,.075,.43,.53]},[x,y,w,hh]=p.box;
      h+=`<a href="#fun" class="ws"><div><small>Word search</small><b>${esc(f.wordsearch.title||'This week\'s puzzle')}</b><p><u>Play it on your screen</u></p></div><div class="crop" style="background-image:url('${F(wi,'p'+p.page+'.jpg')}');background-size:${(100/w).toFixed(1)}% auto;background-position:${(x/(1-w)*100).toFixed(2)}% ${(y/(1-hh)*100).toFixed(2)}%"></div></a>`}
    two.innerHTML=h;two.hidden=!h;
  }
  function place(){const at=!home.hidden;times.hidden=!at;if(at)help.append(cta);else ctaSpot.before(cta)}
  const oldTiles=drawTiles;drawTiles=function(){oldTiles();draw()};
  const oldRoute=route;route=function(){oldRoute();place()};addEventListener('hashchange',place);
  new MutationObserver(draw).observe($('hero-title'),{childList:true,characterData:true,subtree:true});
  draw();place();loadColumns().then(draw);   // the column names can arrive after this file has run
})();
