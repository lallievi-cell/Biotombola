import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root = process.cwd();
const server = createServer(async (req,res)=>{
  try {
    const path = resolve(root, '.' + new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));
    if(!path.startsWith(root+'/')){res.writeHead(403);return res.end();}
    const types={'.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.js':'text/javascript','.webmanifest':'application/manifest+json','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf'};
    const bytes=await readFile(path);
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});
    res.end(bytes);
  } catch {if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port+'/';
const hasAsset=async name=>readFile(resolve(root,'assets',name)).then(()=>true,()=>false);
const rasterBallAvailable=await hasAsset('biotombola-ball.webp');
const rasterButtonAvailable=await hasAsset('biotombola-button.webp');
const rasterTicketAvailable=await hasAsset('biotombola-ticket.webp');
const rasterMedals=await Promise.all(Array.from({length:6},(_,i)=>hasAsset('prize-'+(i+1)+'.webp')));
const browser=await chromium.launch({headless:true});
const errors=[];
async function check(page,label,selectors){
  await page.waitForTimeout(550);
  const metrics=await page.evaluate(selectors=>{
    const v={w:innerWidth,h:innerHeight};
    const out={v,documentHeight:document.documentElement.scrollHeight,documentWidth:document.documentElement.scrollWidth,items:[]};
    for(const s of selectors){const el=document.querySelector(s);if(!el){out.items.push({s,missing:true});continue}const b=el.getBoundingClientRect();const nav=document.querySelector('.player-nav');const navTop=nav&&s!=='.player-nav'?nav.getBoundingClientRect().top:null;out.items.push({s,x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height,coveredByNav:navTop!==null&&b.bottom>navTop+1});}
    return out;
  },selectors);
  const overflow=metrics.documentHeight>metrics.v.h+2||metrics.documentWidth>metrics.v.w+2;
  const outside=metrics.items.filter(x=>x.missing||x.coveredByNav||x.width<1||x.height<1||x.x< -1||x.y< -1||x.right>metrics.v.w+1||x.bottom>metrics.v.h+1);
  console.log(label,JSON.stringify(metrics));
  await page.screenshot({path:'test-results/'+label+'.png',fullPage:true});
  if(overflow||outside.length)errors.push({label,overflow,outside});
}
try{
  const {mkdir}=await import('node:fs/promises');await mkdir('test-results',{recursive:true});
  for(const [w,h] of [[360,640],[390,844],[768,1024],[1366,768],[1920,1080]]){
    const page=await browser.newPage({viewport:{width:w,height:h}});
    page.on('pageerror',e=>errors.push({screen:w+'x'+h,error:e.message}));
    await page.route('https://cdn.jsdelivr.net/**',route=>route.abort());
    page.on('dialog',d=>d.accept());
    await page.goto(base);
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.evaluate(()=>[...document.fonts].some(f=>f.family.includes('Fraunces')&&f.status==='loaded')),true);
    assert.equal(await page.evaluate(()=>[...document.fonts].some(f=>f.family.includes('Source Sans 3')&&f.status==='loaded')),true);
    await page.waitForFunction(()=>{const img=document.querySelector('.hero-print');return img?.complete&&img.naturalWidth>0&&img.currentSrc.endsWith('/biotombola-hero.webp')});
    await page.waitForFunction(()=>document.body.classList.contains('has-ui-skin'));
    assert.match(await page.locator('.home-join .launch-cta').evaluate(el=>getComputedStyle(el,'::before').borderImageSource),/ui-primary\.webp/);
    assert.match(await page.locator('#name').evaluate(el=>getComputedStyle(el).borderImageSource),/ui-input\.webp/);
    await page.locator('#name').fill('Collega');assert.equal(await page.locator('#name').inputValue(),'Collega');await page.locator('#name').fill('');
    await page.waitForFunction(()=>document.body.classList.contains('has-brand-plaque')&&document.body.classList.contains('has-raster-ticket'));
    await page.waitForFunction(()=>document.body.classList.contains('has-hd-brand'));
    assert.match(await page.locator('.poster-brand').evaluate(el=>getComputedStyle(el).backgroundImage),/biotombola-logo-hd\.webp/);
    assert.deepEqual(await page.locator('.brand-plaque').evaluate(el=>[el.naturalWidth,el.naturalHeight]),[1200,400]);
    assert.equal(await page.locator('.poster-logo').count(),0,'do not stretch the low-resolution brand bitmap');
    assert.match(await page.locator('.poster-brand .poster-word').evaluate(el=>getComputedStyle(el).fontFamily),/Fraunces/);
    assert.equal(await page.locator('.poster-brand .poster-word').textContent(),'BioTombola.');
    assert.match(await page.locator('.launch-form-frame').evaluate(el=>getComputedStyle(el,'::before').borderImageSource),/biotombola-ticket\.webp/);
    await check(page,'home-'+w+'x'+h,['#joinForm','.launch-cta','.launch-nav','.launch-poster h1','.launch-form-frame','#showRules','#showIndex']);
    const poster=await page.locator('.launch-poster').boundingBox(),art=await page.locator('.hero-print').boundingBox();
    assert.ok(art.width>=poster.width-1&&art.height>=poster.height-1,'full-bleed key art');
    await page.locator('#showRules').click();
    assert.equal(await page.locator('.help-dialog').isVisible(),true);
    assert.match(await page.locator('.dialog-head').evaluate(el=>getComputedStyle(el,'::after').backgroundImage),/ui-divider\.webp/);
    assert.equal(await page.locator('.launch-shell').evaluate(el=>el.inert),true);
    assert.equal(await page.locator('#closeHelp').evaluate(el=>document.activeElement===el),true);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#closeHelp').evaluate(el=>document.activeElement===el),true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.help-dialog').count(),0);
    assert.equal(await page.locator('#showRules').evaluate(el=>document.activeElement===el),true);
    await page.locator('#showIndex').click();
    assert.equal(await page.locator('.index-entry:visible').count(),90);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#indexQuery').evaluate(el=>document.activeElement===el),true);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#closeHelp').evaluate(el=>document.activeElement===el),true);
    assert.equal(await page.locator('.index-category').count(),90);
    await page.locator('#indexQuery').fill('37');
    assert.equal(await page.locator('.index-entry:visible').count(),1);
    assert.equal(await page.locator('.index-entry:visible b').innerText(),'37');
    await page.locator('#indexQuery').fill('BIOREATTORE');
    assert.equal(await page.locator('.index-entry:visible').count(),2);
    await page.locator('#indexQuery').fill('vettori virali');
    assert.equal(await page.locator('.index-entry:visible').count(),2);
    await page.locator('#indexQuery').fill('50 L bioreattore');
    assert.equal(await page.locator('.index-entry:visible').count(),1);
    assert.equal(await page.locator('.index-entry:visible b').innerText(),'50');
    await page.locator('#indexQuery').fill('zzzz');
    assert.equal(await page.locator('#indexEmpty').isVisible(),true);
    await page.locator('#indexQuery').fill('');
    assert.equal(await page.locator('.index-entry:visible').count(),90);
    await page.locator('#closeHelp').click();
    await page.locator('[data-nav="home:host"]').click();
    await check(page,'organize-'+w+'x'+h,['#create','#demo','#paperGame']);
    await page.locator('#demo').click();
    assert.equal(await page.locator('.person-row.is-ready').count(),3);
    assert.equal(await page.locator('.person-row.is-away').count(),0);
    assert.match(await page.locator('.lobby-readiness').innerText(),/3 pronti \/ 3/);
    assert.equal(await page.locator('#cardCount').isDisabled(),true);
    assert.equal(await page.locator('.ready-meter>i').evaluate(el=>el.style.width),'100%');
    await check(page,'host-lobby-'+w+'x'+h,w<=720?['#start','.invite','#cardCount']:['#start','.people-panel','#hostcard']);
    if(w<=720){await page.locator('[data-nav="host:people"]').click();await check(page,'host-people-'+w+'x'+h,['#start','.people-panel','#hostcard']);await page.locator('[data-nav="host:room"]').click();}
    await page.locator('#start').click();
    assert.match(await page.locator('#draw').evaluate(el=>getComputedStyle(el,'::before').borderImageSource),/ui-primary\.webp/);
    assert.match(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundImage),/ui-table-v2\.webp/);
    const bgSize=await page.evaluate(async()=>{const image=new Image();image.src='./assets/ui-table-v2.webp';await image.decode();return [image.naturalWidth,image.naturalHeight]});
    assert.deepEqual(bgSize,[960,540]);
    await check(page,'host-live-'+w+'x'+h,['#draw','.draw-panel',...(w>=900?['.number-panel','.award-panel']:['.live-host-nav'])]);
    assert.match(await page.locator('.next-award-strip').innerText(),/PROSSIMO PREMIO/);
    assert.match(await page.locator('.next-award-strip strong').innerText(),/Ambo/);
    await page.locator('#hostSettings').click();
    assert.equal(await page.locator('#hostSettings').getAttribute('aria-expanded'),'true');
    for(const id of ['voice','sound','project','full','backup'])assert.equal(await page.locator('#'+id).isVisible(),true);
    await check(page,'host-settings-'+w+'x'+h,['#hostSettingsPanel','#closeHostSettings','#backup','#stage']);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#hostSettingsPanel').isVisible(),false);
    assert.equal(await page.locator('#hostSettings').getAttribute('aria-expanded'),'false');
    await page.locator('#draw').click();
    assert.match(await page.locator('.draw-panel .ball').innerText(),/^([1-9]|[1-8][0-9]|90)$/);
    assert.equal(await page.locator('.draw-panel .progress').getAttribute('aria-valuenow'),'1');
    assert.equal(await page.locator('.next-award-strip').isVisible(),true);
    if(w===390&&h===844)assert.ok(await page.locator('.draw-panel .ball').evaluate(el=>el.getBoundingClientRect().width)>=120,'large operator draw token');
    await check(page,'host-first-draw-'+w+'x'+h,['#draw','.next-award-strip','.draw-panel',...(w>=900?['.number-panel .board']:['.live-host-nav'])]);
    if(w<900){await page.locator('[data-nav="live:numbers"]').click();await check(page,'host-board-'+w+'x'+h,['.number-panel .board','.live-host-nav']);}
    await page.close();
  }
  // Controlled transport fixture: exercise the real player renderer, not real WebRTC.
  const cards=[
    [[4,null,24,null,43,null,65,null,86],[null,13,28,34,null,56,null,76,null],[8,17,null,null,48,null,69,79,null]],
    [[2,12,null,35,null,null,61,72,null],[null,16,23,null,42,52,null,null,83],[9,null,29,39,null,58,null,78,null]],
    [[1,null,21,null,40,50,null,70,null],[null,14,25,32,null,null,64,null,84],[7,18,null,null,49,59,68,null,null]]
  ];
  for(const [w,h] of [[360,640],[390,844],[768,1024],[1366,768]]){
    const page=await browser.newPage({viewport:{width:w,height:h}});
    page.on('pageerror',e=>errors.push({screen:'player-'+w+'x'+h,error:e.message}));
    await page.route('https://cdn.jsdelivr.net/**',route=>route.abort());
    await page.addInitScript(({cards})=>{
      const snapshot={type:'state',room:'ABCDEFGH',round:1,phase:'playing',drawn:[2,4,8,13,16,24,28,34,37,43,48,56,65,79],cards,name:'Collega di laboratorio',people:30,bonus:true,prizes:[],awards:[{kind:'Ambo',number:8,at:3,winners:[{name:'Altro collega',cards:[1]}]}]};
      class E{constructor(){this.handlers={}}on(k,f){(this.handlers[k]??=[]).push(f)}emit(k,v){for(const f of this.handlers[k]||[])f(v)}}
      window.Peer=class extends E{constructor(){super();this.id='fixture';setTimeout(()=>this.emit('open',this.id),0)}connect(){const c=new E();c.open=true;c.send=m=>{if(m.type==='join'){window.__testJoinToken=m.token;if(!localStorage.getItem('test-hold'))setTimeout(()=>c.emit('data',window.__testSnapshot),0)}if(m.type==='pong')window.__testPong=true};c.close=()=>{c.open=false};setTimeout(()=>c.emit('open'),0);window.__testConnection=c;window.__testSnapshot??=snapshot;return c}destroy(){}};
    },{cards});
    await page.goto(base+'?room=ABCDEFGH');
    assert.equal(await page.locator('#code').getAttribute('type'),'hidden');
    assert.equal(await page.locator('#code').inputValue(),'ABCDEFGH');
    assert.equal(await page.locator('.invite-confirm strong').innerText(),'ABCDEFGH');
    await check(page,'join-invite-'+w+'x'+h,['#name','.invite-confirm','.launch-cta','.host-return']);
    await page.locator('#name').fill('Collega di laboratorio');
    await page.locator('#joinForm button[type=submit]').click();
    await page.locator('.card-selector').waitFor();
    await page.waitForFunction(()=>document.body.classList.contains('has-nav-art')&&document.body.classList.contains('has-brand-plaque'));
    assert.equal(await page.locator('.brand-plaque').isVisible(),true);
    await page.waitForFunction(()=>document.body.classList.contains('has-hd-brand')&&document.querySelector('.brand-plaque').naturalWidth===1200);
    assert.equal(await page.locator('.brand-plaque').evaluate(el=>el.naturalHeight),400);
    await page.waitForFunction(()=>document.body.classList.contains('has-marker-art')&&document.body.classList.contains('has-raster-ticket'));
    assert.match(await page.locator('.ticket-grid .cell.marked').first().evaluate(el=>getComputedStyle(el).backgroundImage),/ui-marker\.webp/);
    assert.equal(await page.locator('.player-nav .nav-raster:visible').count(),3);
    assert.match(await page.locator('.player-nav .nav-raster').first().evaluate(el=>getComputedStyle(el).backgroundImage),/ui-nav-raster\.webp/);
    if(rasterTicketAvailable){await page.waitForFunction(()=>document.body.classList.contains('has-raster-ticket'));assert.match(await page.locator('.ticket').evaluate(el=>getComputedStyle(el,'::before').borderImageSource),/biotombola-ticket\.webp/);assert.equal(await page.locator('.ticket-grid .cell').count(),27);}
    assert.equal(await page.locator('.player-recent .recent-tokens b').count(),4);
    assert.equal(await page.locator('.player-recent .recent-tokens b.newest').innerText(),'79');
    assert.match(await page.locator('.player-next-prize').innerText(),/Terno/);
    await page.locator('.player-next-prize').click();
    assert.equal(await page.locator('[data-nav="player:prizes"]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.player-draw-ribbon').isVisible(),false);
    await page.locator('[data-nav="player:cards"]').click();
    await check(page,'player-cards-'+w+'x'+h,['.ticket','.ticket-grid','.card-selector','.player-nav','.playerball','.player-draw-ribbon','.player-next-prize']);
    if(w===390&&h===844)assert.ok(await page.locator('.ticket-grid .cell').first().evaluate(el=>el.getBoundingClientRect().height)>=42,'larger mobile touch targets');
    await page.locator('#manual').click();
    assert.equal(await page.locator('#manual').getAttribute('aria-pressed'),'true');
    assert.match(await page.locator('.ticket-status').innerText(),/tutto in ordine/);
    const marked=page.locator('[data-mark="0:4"]');
    assert.equal(await marked.getAttribute('aria-pressed'),'true');
    await marked.click();
    assert.equal(await page.locator('[data-mark="0:4"]').getAttribute('aria-pressed'),'false');
    assert.match(await page.locator('.ticket-status').innerText(),/1 da segnare/);
    assert.equal(await page.locator('.card-choice.needs-mark').count(),1);
    assert.equal(await page.locator('[data-mark="0:86"]').isDisabled(),true);
    await page.locator('[data-mark="0:4"]').click();
    assert.match(await page.locator('[data-mark="0:4"]').evaluate(el=>getComputedStyle(el).backgroundImage),/ui-marker\.webp/);
    assert.match(await page.locator('.ticket-status').innerText(),/tutto in ordine/);
    await check(page,'player-manual-'+w+'x'+h,['.ticket','.ticket-grid','.card-controls','.player-nav']);
    await page.locator('#manual').click();
    await page.locator('[data-card="2"]').click();
    assert.equal(await page.locator('.ticket').count(),1);
    assert.equal(await page.locator('[data-card="2"]').getAttribute('aria-pressed'),'true');
    await page.locator('[data-nav="player:board"]').click();
    await check(page,'player-board-'+w+'x'+h,['.player-pane[data-player-pane=board] .board','.player-nav']);
    await page.locator('[data-nav="player:prizes"]').click();
    if(rasterMedals.every(Boolean)){await page.waitForFunction(()=>{const images=[...document.querySelectorAll('.player-pane[data-player-pane=prizes] .prizes img[data-prize-art]')];return images.length===6&&images.every((el,i)=>el.complete&&el.naturalWidth>0&&el.currentSrc.endsWith('/prize-'+(i+1)+'.webp'))});}
    await check(page,'player-prizes-'+w+'x'+h,['.player-pane[data-player-pane=prizes] .prizes','.player-nav']);
    await page.locator('[data-nav="player:cards"]').click();
    assert.equal(await page.locator('[data-card="2"]').getAttribute('aria-pressed'),'true');
    // Simulate a prize broadcast after joining; the winning cartella remains selected.
    await page.evaluate(()=>{
      const snap=window.__testSnapshot;
      window.__testConnection.emit('data',{...snap,drawn:[...snap.drawn,70],awards:[...snap.awards,{kind:'Terno',number:70,at:snap.drawn.length+1,winners:[{name:snap.name,cards:[3]}]}]});
    });
    await page.locator('#toast.personal-win.show').waitFor();
    assert.equal(await page.locator('#toast .award-sparks i').count(),8);
    assert.equal(await page.locator('#toast .award-sparks').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
    assert.match(await page.locator('#toast').innerText(),/HAI VINTO/);
    assert.match(await page.locator('#toast').innerText(),/Cartella 3/);
    if(rasterMedals[1])await page.waitForFunction(()=>{const img=document.querySelector('#toast img[data-prize-art="2"]');return img?.complete&&img.naturalWidth>0&&img.currentSrc.endsWith('/prize-2.webp')});
    await check(page,'player-win-'+w+'x'+h,['#toast','#viewAward','#dismissAward','.player-nav']);
    await page.locator('#viewAward').click();
    assert.equal(await page.locator('.personal-award').isVisible(),true);
    assert.match(await page.locator('.personal-award').evaluate(el=>getComputedStyle(el).backgroundImage),/ticket-stock\.svg/);
    assert.equal(await page.locator('#toast.show').count(),0);
    await page.locator('[data-nav="player:cards"]').click();
    assert.equal(await page.locator('[data-card="2"]').getAttribute('aria-pressed'),'true');
    // A final result has its own layout, but tickets and board remain reachable.
    await page.evaluate(()=>{window.__preFinal=JSON.parse(localStorage.getItem('biotombola:snapshot:ABCDEFGH')).data;const p=window.__preFinal;window.__testConnection.emit('data',{...p,phase:'finished',drawn:Array.from({length:90},(_,i)=>i+1),prizes:['','','','','','Premio speciale'],awards:['Ambo','Terno','Quaterna','Cinquina','Tombola','Tombolino'].map((kind,i)=>({kind,number:i+10,at:i+10,winners:[{name:p.name,cards:[1]}]}))})});
    assert.equal(await page.locator('body.finished-player').count(),1);
    assert.equal(await page.locator('.playerball').isVisible(),false);
    assert.equal(await page.locator('[data-nav="player:prizes"]').getAttribute('aria-pressed'),'true');
    assert.match(await page.locator('.finale h2').innerText(),/tombolino/i);
    assert.equal(await page.locator('.finale-gift').innerText(),'Premio speciale');
    assert.equal(await page.locator('#toast.show').count(),0);
    await check(page,'player-finale-'+w+'x'+h,['.finale','.finale-award','.round-complete-note','.player-pane[data-player-pane="prizes"]','.player-nav']);
    await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('biotombola:snapshot:ABCDEFGH')).data;p.awards.at(-1).winners=Array.from({length:80},(_,i)=>({name:i===79?p.name:'Collega_Laboratorio_'+String(i).padStart(3,'0'),cards:[1,2,3]}));window.__testConnection.emit('data',p)});
    assert.match(await page.locator('.finale-ties').innerText(),/80 vincitori/);
    const list=page.locator('.winner-details').last();
    assert.match(await list.locator('summary').innerText(),/80 vincitori/);
    await list.locator('summary').click();
    assert.equal(await list.locator('.winner-list-row').count(),80);
    assert.equal(await list.locator('.winner-list-row.is-you').count(),1);
    await page.evaluate(()=>window.__testConnection.emit('data',JSON.parse(localStorage.getItem('biotombola:snapshot:ABCDEFGH')).data));
    assert.equal(await list.getAttribute('open'),'');
    await list.locator('summary').click();
    await check(page,'player-finale-ties-'+w+'x'+h,['.finale','.finale-award','.round-complete-note','.player-pane[data-player-pane="prizes"]','.player-nav']);
    await page.locator('[data-nav="player:cards"]').click();
    assert.equal(await page.locator('.finale').isVisible(),false);
    await check(page,'player-final-cards-'+w+'x'+h,['.ticket','.player-nav']);
    await page.locator('[data-nav="player:board"]').click();
    await check(page,'player-final-board-'+w+'x'+h,['.player-pane[data-player-pane="board"]','.player-nav']);
    await page.evaluate(()=>window.__testConnection.emit('data',window.__preFinal));
    await page.locator('[data-nav="player:cards"]').click();
    if(w===390&&h===844){
      const token=await page.evaluate(()=>window.__testJoinToken);
      const old=await page.evaluate(()=>{window.__testOld=window.__testConnection;const current=JSON.parse(localStorage.getItem('biotombola:snapshot:ABCDEFGH')).data;window.__testSnapshot={...current,drawn:[...current.drawn,84]};window.__testConnection.emit('data',{type:'ping'});return current.drawn.length});
      assert.equal(await page.evaluate(()=>window.__testPong),true);
      await page.evaluate(()=>window.__testOld.emit('close'));
      await page.locator('.connection-note').waitFor();
      assert.equal(await page.locator('[data-card="2"]').getAttribute('aria-pressed'),'true');
      await page.waitForFunction(()=>window.__testConnection!==window.__testOld);
      await page.waitForFunction(()=>!document.querySelector('.connection-note'));
      assert.equal(await page.locator('.playerball .progress').getAttribute('aria-valuenow'),String(old+1));
      assert.equal(await page.evaluate(()=>window.__testJoinToken),token);
      await page.evaluate(()=>{localStorage.setItem('test-hold','1')});
      await page.reload();
      await page.locator('#joinForm button[type=submit]').click();
      await page.locator('.connection-note').waitFor();
      assert.equal(await page.locator('.ticket-grid .cell').count(),27);
      assert.equal(await page.locator('.playerball .hint').count(),0,'connection note replaces redundant hint');
      assert.equal(await page.locator('.playerball .progress').getAttribute('aria-valuenow'),String(old+1));
      await check(page,'player-cached-recovery-'+w+'x'+h,['.ticket','.connection-note','.player-nav']);
      await page.waitForFunction(()=>!!window.__testJoinToken);
      assert.equal(await page.evaluate(()=>window.__testJoinToken),token);
      await page.evaluate(()=>{window.__testConnection.emit('data',JSON.parse(localStorage.getItem('biotombola:snapshot:ABCDEFGH')).data)});
      await page.waitForFunction(()=>!document.querySelector('.connection-note'));
      await page.evaluate(()=>window.__testConnection.emit('data',{type:'reject',message:'Accesso non disponibile.'}));
      await page.locator('.waiting').waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem('biotombola:snapshot:ABCDEFGH')),null);
      assert.equal(await page.locator('.ticket').count(),0);
    }
    await page.close();
  }
  // The actual public room screen consumes the same local-storage snapshot as the host.
  for(const [w,h] of [[1280,720],[1920,1080]]){
    const page=await browser.newPage({viewport:{width:w,height:h}});
    await page.route('https://cdn.jsdelivr.net/**',route=>route.abort());
    await page.addInitScript(()=>localStorage.setItem('biotombola:screen:ABCDEFGH',JSON.stringify({room:'ABCDEFGH',round:1,phase:'playing',drawn:[2,4,8,16,24,37],awards:[],people:30,bonus:false,updated:Date.now()})));
    await page.goto(base+'?screen=ABCDEFGH');
    if(rasterBallAvailable){await page.waitForFunction(()=>document.body.classList.contains('has-raster-ball'));assert.equal(await page.locator('.ball').innerText(),'37');assert.match(await page.locator('.ball').evaluate(el=>getComputedStyle(el).backgroundImage),/biotombola-ball\.webp/);}
    await page.waitForFunction(()=>{const img=document.querySelector('img[data-science="monitor"]');return img?.complete&&img.naturalWidth===96&&img.currentSrc.endsWith('/science-monitor.webp')});
    for(const [number,category,width] of [[36,'reactor',112],[5,'liquid',96],[13,'quality',96],[25,'assay',96],[14,'team',96],[1,'culture',96],[16,'filter',96],[29,'report',96],[9,'cell',96],[18,'dna',96],[61,'vector',96],[86,'coffee',96],[90,'release',96]]){
      await page.evaluate(number=>{const k='biotombola:screen:ABCDEFGH',p=JSON.parse(localStorage.getItem(k));p.drawn=[2,4,8,number];localStorage.setItem(k,JSON.stringify(p));window.dispatchEvent(new StorageEvent('storage',{key:k}));},number);
      await page.waitForFunction(({category,width})=>{const img=document.querySelector('img[data-science="'+category+'"]');return img?.complete&&img.naturalWidth===width&&img.currentSrc.endsWith('/science-'+category+'.webp')},{category,width});
      assert.equal(await page.locator('.ball').innerText(),String(number));
    }
    assert.ok(await page.locator('.next-prize-icon').evaluate(el=>el.getBoundingClientRect().width)>=88,'readable prize art on projector');
    assert.ok(await page.locator('.stage-side').evaluate(el=>el.scrollHeight<=el.clientHeight+2),'all prizes fit on projector in the standard state');
    await check(page,'stage-'+w+'x'+h,['.stage-main .ball','.stage-main .board','.stage-side','.next-prize-icon']);
    await page.evaluate(()=>{
      const k='biotombola:screen:ABCDEFGH',p=JSON.parse(localStorage.getItem(k));
      p.phase='finished';p.drawn=Array.from({length:76},(_,i)=>i+1);p.awards=['Ambo','Terno','Quaterna','Cinquina','Tombola'].map((kind,i)=>({kind,number:[8,24,37,56,76][i],at:[8,24,37,56,76][i],winners:[{name:'Collega '+(i+1),cards:[1]}]}));localStorage.setItem(k,JSON.stringify(p));window.dispatchEvent(new StorageEvent('storage',{key:k}));
    });
    assert.equal(await page.locator('.finale.finale-arrival').count(),1);
    assert.equal(await page.locator('.finale .award-sparks i').count(),22);
    if(rasterMedals[4])await page.waitForFunction(()=>{const img=document.querySelector('.finale .finale-award');return img?.complete&&img.naturalWidth>0&&img.currentSrc.endsWith('/prize-5.webp')});
    await check(page,'stage-finale-'+w+'x'+h,['.finale','.finale-award','.stage-results']);
    await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'biotombola:screen:ABCDEFGH'})));
    assert.equal(await page.locator('.finale-arrival,.award-sparks').count(),0,'same result must not replay celebration');
    await page.evaluate(()=>{const k='biotombola:screen:ABCDEFGH',p=JSON.parse(localStorage.getItem(k));p.awards.at(-1).winners=Array.from({length:80},(_,i)=>({name:'Collega_Laboratorio_'+String(i).padStart(3,'0'),cards:[1,2,3]}));localStorage.setItem(k,JSON.stringify(p));window.dispatchEvent(new StorageEvent('storage',{key:k}));});
    assert.match(await page.locator('.finale-ties').innerText(),/80 vincitori/);
    assert.match(await page.locator('.stage-results .prize.won').last().innerText(),/altri 79/);
    await check(page,'stage-finale-ties-'+w+'x'+h,['.finale','.finale-award','.stage-results']);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>{const k='biotombola:screen:ABCDEFGH',p=JSON.parse(localStorage.getItem(k));p.round++;localStorage.setItem(k,JSON.stringify(p));window.dispatchEvent(new StorageEvent('storage',{key:k}));});
    assert.equal(await page.locator('.award-sparks').count(),0);
    assert.equal(await page.locator('.finale-award').evaluate(el=>getComputedStyle(el).animationName),'none');
    await page.close();
  }
  // Real invitation QR, generated by the locally bundled library with no CDN.
  const qrPage=await browser.newPage({viewport:{width:1280,height:720}});
  await qrPage.route('https://cdn.jsdelivr.net/**',route=>route.abort());
  await qrPage.addInitScript(()=>localStorage.setItem('biotombola:screen:ABCDEFGH',JSON.stringify({room:'ABCDEFGH',phase:'lobby',round:1,people:12,awards:[],drawn:[]})));
  await qrPage.goto(base+'?screen=ABCDEFGH');
  await qrPage.waitForFunction(()=>[...document.querySelectorAll('#stageqr canvas,#stageqr img')].some(el=>el.tagName==='CANVAS'?el.width>0:el.complete&&el.naturalWidth>0));
  assert.equal(await qrPage.locator('.stage-join .roomcode').innerText(),'ABCDEFGH');
  await qrPage.waitForFunction(()=>document.body.classList.contains('has-hd-brand'));
  assert.match(await qrPage.locator('.stage-brand').evaluate(el=>getComputedStyle(el).backgroundImage),/biotombola-logo-hd\.webp/);
  await check(qrPage,'stage-invite-1280x720',['#stageqr','.stage-join .roomcode','.stage-poster-copy']);
  const poster=await qrPage.locator('.stage-poster-copy').boundingBox(),posterArt=await qrPage.locator('.stage-poster-copy img').boundingBox();
  assert.ok(posterArt.width>=poster.width-2&&posterArt.height>=poster.height-2,'projector invitation full-bleed artwork');
  assert.equal(await qrPage.locator('.stage-poster-copy img').evaluate(el=>el.complete&&el.naturalWidth>=960),true);
  await qrPage.close();
  // Offline app shell: first load is online, subsequent navigation is cached.
  const offline=await browser.newContext({viewport:{width:390,height:844}});
  const op=await offline.newPage();
  await op.route('https://cdn.jsdelivr.net/**',route=>route.abort());
  await op.goto(base);
  await op.evaluate(()=>navigator.serviceWorker.ready);
  await op.reload();
  await op.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await offline.setOffline(true);
  await op.reload();
  await op.evaluate(()=>document.fonts.ready);
  assert.equal(await op.evaluate(()=>[...document.fonts].some(f=>f.family.includes('Source Sans 3')&&f.status==='loaded')),true);
  await op.waitForFunction(()=>document.body.classList.contains('has-ui-skin')&&document.body.classList.contains('has-hd-brand'));
  assert.match(await op.locator('.poster-brand').evaluate(el=>getComputedStyle(el).backgroundImage),/biotombola-logo-hd\.webp/);
  assert.match(await op.locator('#name').evaluate(el=>getComputedStyle(el).borderImageSource),/ui-input\.webp/);
  await op.locator('[data-nav="home:host"]').click();
  await op.locator('#paperGame').click();
  assert.equal(await op.locator('#paperForm').count(),1);
  console.log('Offline app shell and paper mode: passed');
  await offline.close();
  if(errors.length){console.error(JSON.stringify(errors,null,2));process.exitCode=1;}
}finally{await browser.close();await new Promise(r=>server.close(r));}
