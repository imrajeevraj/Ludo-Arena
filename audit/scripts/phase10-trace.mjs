import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [site, output] = process.argv.slice(2);
const root = path.resolve(site);
mkdirSync(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.svg':'image/svg+xml', '.json':'application/json', '.woff2':'font/woff2' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(root + path.sep) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, {'Content-Type':mime[path.extname(file)] || 'application/octet-stream'}).end(readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({headless:true});
const mobile=process.argv.includes('--mobile');
const context = await browser.newContext({ isMobile:mobile,hasTouch:mobile,viewport:mobile?{width:390,height:844}:{width:800,height:800}, recordVideo:{dir:output,size:{width:800,height:800}} });
const page = await context.newPage();
const shot = label => page.screenshot({path:path.join(output,label+'.png')});
const report = { browser:browser.version(), harness:'Angular development component hooks, real RAF and Web Audio', actions:[], errors:[] };
page.on('pageerror', error => report.errors.push(error.message));
try {
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('.home-screen').waitFor();
  await shot('home-screen');
  await page.getByRole('button',{name:'Game settings',exact:true}).first().click();
  await shot('settings');
  await page.locator('.modal-close').click();
  await page.locator('.home-actions > button:first-child').click();
  await shot('setup');
  await page.locator('.start-game-btn').click();
  await page.locator('.game-screen').waitFor();
  // Installed exclusively by the QA runner. No test hook is compiled into either release.
  await page.evaluate(() => {
    const app = window.ng.getComponent(document.querySelector('app-root'));
    const qa = window.ludoTrace = { app, events:[], frames:[], id:0, seq:0 };
    const mark = (event, detail) => qa.id && qa.events.push({event, detail, id:qa.id, sequence:++qa.seq, ms:performance.now()});
    qa.mark = mark;
    function wrap(obj, name, before, after) {
      const original = obj[name];
      obj[name] = function(...args) {
        before?.(...args);
        const result = original.apply(this,args);
        after?.(result,...args);
        return result;
      };
    }
    wrap(app.coordinator,'beginRollRequest',null,epoch=>{if(epoch!==null) mark('INPUT_ACCEPTED')});
    wrap(app.engine,'evaluateRoll',null,decision=>mark('LEGAL_MOVES_READY',decision));
    wrap(app.coordinator,'beginTokenSelection',null,epoch=>{if(epoch!==null) mark('TOKEN_SELECTION')});
    wrap(app.coordinator,'markTokenMoving',()=>mark('TOKEN_MOVE_START'));
    wrap(app.coordinator,'completeTurn',()=>mark('NEXT_PLAYER_READY'));
    wrap(app.engine,'move',null,outcome=>mark('TOKEN_MOVE_END',{captures:outcome.captures,home:outcome.finished}));
    wrap(app.engine,'resolveTurn',null,()=>mark('TURN_ADVANCED'));
    wrap(app.tokenAnimation,'animateCaptures',()=>mark('CAPTURE_START'),p=>p.then(()=>mark('CAPTURE_END')));
    wrap(app.visualEffects,'spawnHomeCompletion',()=>mark('HOME_REACHED'));
    wrap(app.haptics,'trigger',kind=>mark('HAPTIC',kind));
    const scheduler = app.scheduler;
    const runTimeline = scheduler.runTimeline.bind(scheduler);
    scheduler.runTimeline = (segments,opts) => runTimeline(segments.map(segment=>({
      ...segment,
      onEnter:()=>{mark('ENTER',segment.name); segment.onEnter?.()},
      onExit:()=>{mark('EXIT',segment.name); segment.onExit?.()}
    })),opts);
    let cue;
    wrap(app.audio,'play',sound=>{cue=sound;mark('CUE',sound)},()=>{cue=undefined});
    wrap(OscillatorNode.prototype,'start',time=>mark('OSCILLATOR_START',{cue,time}));
    const ctx=app.audio.context;
    if(ctx) {
      const stream=ctx.createMediaStreamDestination();
      app.audio.masterGain.connect(stream);
      const recorder=new MediaRecorder(stream.stream);
      const chunks=[];
      recorder.ondataavailable=e=>chunks.push(e.data);
      qa.finishAudio = () => new Promise(resolve=>{
        recorder.onstop=async()=>{const reader=new FileReader(); reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks))};
        recorder.stop();
      });
      recorder.start();
    }
    let last=0;
    function frame(t) {
      if(qa.active && !qa.seenDice && document.querySelector('.dice-3d-stage.is-rolling')){mark('FIRST_ROLL_FRAME');qa.seenDice=true;}
      const moving=document.querySelector('.hopping-token-stage app-token');
      if(moving && qa.active && !qa.events.some(e=>e.id===qa.id&&e.event==='MOVING_NUMBER'))mark('MOVING_NUMBER',moving.textContent.trim());
      if(qa.id && qa.active && last) qa.frames.push({id:qa.id,dt:t-last,at:t});
      last=t;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  const cases = [
    ...[1,2,3,4,5,6].map((face,i)=>({name:'forward-'+face,count:[2,3,4,5,6,7][i],face})),
    {name:'release',count:8,face:6}, {name:'single-capture',count:5,face:2},
    {name:'multiple-capture',count:7,face:3}, {name:'home-lane',count:8,face:4},
    {name:'home',count:6,face:1}, {name:'invalid-six',count:4,face:6},
    {name:'winner',count:2,face:1}, {name:'reduced',count:4,face:2},
    {name:'background',count:3,face:2}, {name:'player-exit',count:5,face:1}, {name:'stack',count:4,face:3}
  ];
  for(const scenario of cases) {
    await page.emulateMedia({reducedMotion:scenario.name==='reduced'?'reduce':'no-preference'});
    const result=await page.evaluate(async s=>{
      const qa=window.ludoTrace, app=qa.app;
      app.setPlayerCount(s.count);
      app.types=Array(s.count).fill('human');
      app.startGame();
      const eng=app.engine, player=eng.currentPlayer, finish=eng.route.finish;
      const name=s.name;
      const start = name==='release' ? -1 : ['home','winner','invalid-six'].includes(name) ? finish-1 : name==='home-lane'?eng.route.homeStart-2:3;
      player.tokens=[start,-1,-1,-1];
      if(name==='invalid-six'||name==='winner'){player.tokens=[start,finish,finish,finish];player.finished=3;}
      if(name.includes('capture')){
        const enemy=eng.players[1];
        let found=false;
        for(let pos=1;pos<eng.route.homeStart-s.face && !found;pos++){
          player.tokens[0]=pos;
          const dest=eng.getCoordinate(player.color,pos+s.face);
          for(let opp=0;opp<eng.route.homeStart;opp++){
            const xy=eng.getCoordinate(enemy.color,opp);
            if(xy?.[0]!==dest[0] || xy[1]!==dest[1])continue;
            enemy.tokens[0]=opp;
            if(name==='multiple-capture') enemy.tokens[1]=opp;
            if(eng.previewCaptures(0,s.face,player).length){found=true;break;}
          }
        }
        if(!found)throw Error('No legal capture fixture');
      }
      if(name==='stack'){player.tokens=[3,3,3,3];}
      const before=player.tokens[0], prior=player.id;
      const expectedPath=eng.getStepCoordinates(player.color,before,s.face).map(coord=>app.toDisplayCoord(coord));
      const roll=app.diceService.roll;
      app.diceService.roll=()=>s.face;
      app.refresh();
      await new Promise(requestAnimationFrame);
      qa.id++; qa.active=true;qa.seenDice=false;qa.mark('INPUT_RECEIVED',name);
      try {
        if(name==='player-exit'){app.requestPlayerForfeit(eng.players[1].id);app.confirmPlayerForfeit();}
        else{
          const a=app.rollDice(prior), b=app.rollDice(prior);
          if(name==='background'){qa.mark('HIDDEN');app.coordinator.handleVisibilityHidden();}
          await Promise.all([a,b]);
          if(name==='stack'){
            await new Promise(requestAnimationFrame);
            const choices=[...document.querySelectorAll('.move-choice')];
            qa.mark('STACK_CHOICES',choices.map(el=>[el.textContent.trim(),el.disabled,el.tabIndex]));
            choices[2]?.focus();choices[2]?.click();
            const limit=performance.now()+8000;
            while(app.animatingMove && performance.now()<limit) await new Promise(requestAnimationFrame);
          }else if(eng.phase==='SELECTING_TOKEN') await Promise.all([app.selectToken(0),app.selectToken(0)]);
        }
        if(name==='background'){qa.mark('VISIBLE');app.coordinator.handleVisibilityVisible();}
        await new Promise(requestAnimationFrame);
        return {id:qa.id,name,count:s.count,face:s.face,before,after:player.tokens[0],finish,phase:eng.phase,changedPlayer:prior!==eng.currentPlayer.id,
          tokens:[...player.tokens],captures:player.captured,ranking:[...eng.ranking],visited:app.tokenAnimation.visitedDisplaySteps(),expectedPath,
          displayed:app.diceAnimation.getFaceForPlayer(prior),pips:[...document.querySelectorAll('.dice-cube:first-of-type .cube-face')].slice(0,6).map(f=>f.querySelectorAll('i.visible').length),forfeited:eng.players.filter(p=>p.status==='forfeited').length,diagnostics:app.audio.getDiagnostics()};
      } finally {qa.active=false;app.diceService.roll=roll;}
    },scenario);
    report.actions.push(result);
    await shot(scenario.name);
  }
  if(process.argv.includes('--complete-matches')) {
    await page.emulateMedia({reducedMotion:'reduce'});
    report.fullMatches=[];
    for(const count of [2,3,4,5,6,7,8]){
      const matchContext=await browser.newContext({reducedMotion:'reduce'});
      const matchPage=await matchContext.newPage();
      await matchPage.goto('http://127.0.0.1:'+server.address().port);
      await matchPage.locator('.home-actions button').first().click();
      await matchPage.locator('[name=playerCount]').selectOption(String(count));
      await matchPage.locator('.start-game-btn').click();
      await matchPage.locator('button.dice-3d-stage:enabled').first().waitFor();
      const match=await matchPage.evaluate(async count=>{
        const app=window.ng.getComponent(document.querySelector('app-root'));
        if(app.engine.players.length!==count)throw Error('Wrong starting count');
        const engine=app.engine;
        let rolls=0,moves=0;
        while(engine.phase!=='GAME_OVER'){
          if(++rolls>20000)throw Error('Match stalled');
          await app.rollDice(engine.currentPlayer.id);
          if(engine.phase==='SELECTING_TOKEN')await app.selectToken(engine.legalMoves()[0]);
          if(rolls%20===0)await new Promise(requestAnimationFrame);
        }
        moves=engine.accounting.reduce((sum,seat)=>sum+seat.manual+seat.automatic,0);
        return {count,rolls,moves,ranking:[...engine.ranking],complete:engine.phase==='GAME_OVER'};
      },count);
      assert.equal(match.ranking.length,count);
      report.fullMatches.push(match);
      await matchContext.close();
    }
  }
  const audio=await page.evaluate(()=>window.ludoTrace.finishAudio?.());
  if(audio) writeFileSync(path.join(output,'game-mix.webm'),Buffer.from(audio,'base64'));
} finally {
  try { Object.assign(report,await page.evaluate(()=>({events:window.ludoTrace?.events,frames:window.ludoTrace?.frames}))); } finally {
    writeFileSync(path.join(output,'timeline.json'),JSON.stringify(report,null,2));
    await context.close(); await browser.close(); server.close();
  }
}
assert.equal(report.errors.length,0);
