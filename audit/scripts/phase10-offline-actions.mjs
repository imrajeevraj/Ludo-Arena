import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {waitForPrecache} from '../../scripts/release/wait-for-precache.mjs';
const [site,output]=process.argv.slice(2),root=path.resolve(site);
const native=process.argv.includes('--native');
const diagnose=process.argv.includes('--diagnostics');
const probeInput=process.argv.includes('--probe-input');
const facesOnly=process.argv.includes('--faces-only');
const pkg='com.smvmsoftware.ludoarena'+(site.toLowerCase().includes('commercial')?'.commercial':'');
const serial=process.env.ANDROID_SERIAL||'emulator-5554';
const adbPath=path.join(process.env.ANDROID_HOME||path.join(process.env.LOCALAPPDATA,'Android','Sdk'),'platform-tools','adb.exe');
const adb=(args,input)=>execFileSync(adbPath,['-s',serial,...args],{encoding:'utf8',input,timeout:45000}).trim();
const file='files/ludo-arena-checkpoints/ludo-arena-save.json';
const checkpoint=()=>{try{return JSON.parse(adb(['shell','run-as',pkg,'cat',file]));}catch{return null;}};
const port=9486;
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const server=createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const f=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!f.startsWith(root+path.sep)||!existsSync(f))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser,context,page,priorAirplane;
async function nativePage(save) {
 await browser?.close();browser=null;
 adb(['shell','am','force-stop',pkg]);
 if(save)adb(['shell','-T','run-as',pkg,'tee',file],JSON.stringify(save));
 adb(['shell','am','start','-W','-n',pkg+'/com.smvmsoftware.ludoarena.MainActivity']);
 const pid=adb(['shell','pidof',pkg]);
 adb(['forward','tcp:'+port,'localabstract:webview_devtools_remote_'+pid]);
 for(let i=0;i<30&&!browser;i++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:2000});}catch{await delay(300);}}
 page=browser.contexts()[0].pages()[0];
 page.on('pageerror',e=>report.errors.push(e.message));
}
const report={status:'INCOMPLETE',actions:[],errors:[],manifestSha256:native?null:createHash('sha256').update(readFileSync(path.join(root,'ngsw.json'))).digest('hex')};
try{
 if(native){
  assert.match(serial,/^emulator-\d+$/);
  assert.match(adb(['emu','avd','name']),/LudoArena_API36_Phone/);
  adb(['install','-r',root]);adb(['shell','pm','clear',pkg]);
  const installed=adb(['shell','pm','path',pkg]).split('package:')[1].trim();
  report.installedSha256=adb(['shell','sha256sum',installed]).split(' ')[0];
  assert.equal(report.installedSha256,createHash('sha256').update(readFileSync(root)).digest('hex'));
  priorAirplane=adb(['shell','settings','get','global','airplane_mode_on']);
  adb(['shell','cmd','connectivity','airplane-mode','enable']);await nativePage();
 }else{
  browser=await chromium.launch({channel:process.env.LUDO_QA_CHROMIUM_CHANNEL});context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
 }
 report.stage='open';
 if(!native)await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('.home-screen').waitFor();
 if(!native)await waitForPrecache(page,Object.keys(JSON.parse(readFileSync(path.join(root,'ngsw.json'))).hashTable));
 await page.locator('.home-actions button').first().click();
 await page.locator('[name=playerCount]').selectOption('4');
 report.stage='create table';
 await page.locator('.start-game-btn').click();
 await page.locator('app-ludo-board').waitFor();
 if(!native)await context.setOffline(true);
 if(native)for(let i=0;i<40&&!checkpoint();i++)await delay(250);
 const seed=native?checkpoint():await page.evaluate(()=>JSON.parse(localStorage.getItem('ludo-arena-save')));
 const cases=['face1','face2','face3','face4','face5','face6'];
 if(!facesOnly)cases.push('single','multiple','home','invalid','stack','winner','reduced');
 for(const [i,name] of cases.entries()){
  const face=i<6?i+1:['single','multiple'].includes(name)?5:name==='invalid'?6:name==='stack'?3:1;
  const save=structuredClone(seed);save.revision+=100*(i+1);
  const [a,b,c]=save.engine.players;
  a.tokens[0]=['home','invalid','winner'].includes(name)?55:['single','multiple'].includes(name)?13:3;
  if(name==='invalid'||name==='winner'){a.tokens=[55,56,56,56];a.finished=3;}
  if(name==='stack')a.tokens.fill(3);
  if(name==='single'||name==='multiple')b.tokens[0]=5;
  if(name==='multiple')c.tokens[0]=44;
  if(native)await nativePage(save);else await page.evaluate(s=>localStorage.setItem('ludo-arena-save',JSON.stringify(s)),save);
  await page.emulateMedia({reducedMotion:name==='reduced'?'reduce':'no-preference'});
  report.stage='restore-'+name;
  if(!native)await page.reload();
  await page.locator('.continue-button,app-ludo-board').first().waitFor();
  if(await page.locator('.continue-button').isVisible())await page.locator('.continue-button').click();
  await page.locator('app-ludo-board').waitFor();
  const button=page.locator('button.dice-3d-stage:enabled').first();
  await button.waitFor();
  const session=diagnose&&!native?await context.newCDPSession(page):null;
  if(session)await session.send('Performance.enable');
  const metrics=async()=>session?Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value])):null;
  const before=await metrics();
  await page.evaluate(({face,probeInput})=>{
   const source=crypto.getRandomValues.bind(crypto);
   crypto.getRandomValues=arr=>arr instanceof Uint32Array&&arr.length===1?arr.fill(Math.floor((face-.5)*0x100000000/6)):source(arr);
   const q=window.observation={frames:[],stages:[],tones:[],haptics:[],numbers:[],home:0,start:null,first:null};
   const control=document.querySelector('button.dice-3d-stage:enabled');
   const lift=control?.querySelector('.dice-lift-wrapper');
   const cube=control?.querySelector('.dice-cube');
   const initialLift=lift?.style.transform;
   const initialRotation=cube?.style.transform;
   if(probeInput){
    q.input={trusted:false,firstPress:null,firstSpin:null};
    control.addEventListener('click', event=>{
     q.start=performance.now();
     q.input.trusted=event.isTrusted;
    },{capture:true,once:true});
   }
   const oscStart=OscillatorNode.prototype.start, set=AudioParam.prototype.setValueAtTime, freq=new WeakMap();
   AudioParam.prototype.setValueAtTime=function(v,...args){freq.set(this,v);return set.call(this,v,...args)};
   OscillatorNode.prototype.start=function(...args){q.tones.push({at:performance.now(),freq:freq.get(this.frequency)});return oscStart.apply(this,args)};
   navigator.vibrate=v=>{q.haptics.push({at:performance.now(),v});return true;};
   const board=document.querySelector('.board');
   const firstCell=board?.querySelector('.cell,.board-cell');
   q.staticNodesRetained=null;
   q.longTasks=[];
   if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
    const observer=new PerformanceObserver(entries=>q.longTasks.push(...entries.getEntries().map(e=>({at:e.startTime,ms:e.duration}))));
    observer.observe({type:'longtask'});
   }
   let prev,stage;const homes=new WeakSet();
   function frame(t){
    const hop=document.querySelector('.hopping-token-stage'),dice=!!document.querySelector('.dice-3d-stage.is-rolling');
    const kind=dice?'dice':hop?'forward':document.querySelector('.captured-traveler')?'reverse':'idle';
    if(q.start!==null&&kind!=='idle'&&prev)q.frames.push(t-prev);
    if(q.start!==null&&dice&&q.first===null)q.first=performance.now();
    if(q.input?.trusted && q.start!==null){
     if(q.input.firstPress===null && lift?.style.transform!==initialLift)q.input.firstPress=performance.now();
     if(q.input.firstSpin===null && cube?.style.transform!==initialRotation)q.input.firstSpin=performance.now();
    }
    if(stage!==kind){q.stages.push(kind);stage=kind;}
    if(hop){
     q.numbers.push(hop.textContent.trim());
     const same=board===document.querySelector('.board')&&(!firstCell||firstCell.isConnected);
     q.staticNodesRetained=q.staticNodesRetained!==false&&same;
    }
    for(const e of document.querySelectorAll('.home-celebration-anchor'))if(!homes.has(e)){q.home++;homes.add(e);}
    prev=t;requestAnimationFrame(frame);
   }requestAnimationFrame(frame);
  },{face,probeInput});
  if(probeInput) await button.click();
  else await button.evaluate(el=>{window.observation.start=performance.now();el.click();el.click();});
  let choices=[];
  if(face===6&&name!=='invalid'||name==='stack'){
   await page.locator('.move-choice').first().waitFor();
   choices=await page.locator('.move-choice').evaluateAll(els=>els.map(e=>[e.textContent.trim(),e.disabled,e.tabIndex]));
   const choice=page.locator('.move-choice').nth(name==='stack'?2:0);
   await choice.focus();await page.keyboard.press('Enter');
  }
  if(native){
   let confirmed=false;
   for(let i=0;i<100;i++){const end=checkpoint();if(end?.engine?.stats?.totalRolls===1){confirmed=true;break;}await delay(150);}
   assert.ok(confirmed,'Expected committed roll');
   await page.waitForFunction(()=>!document.querySelector('.dice-3d-stage.is-rolling,.hopping-token-stage,.captured-traveler'));
  }else await page.waitForFunction(()=>JSON.parse(localStorage.getItem('ludo-arena-save')).engine.stats.totalRolls===1 && !document.querySelector('.dice-3d-stage.is-rolling,.hopping-token-stage,.captured-traveler'));
  if(['multiple','single'].includes(name))await page.waitForFunction(()=>window.observation.stages.includes('reverse')&&window.observation.stages.at(-1)==='idle');
  const r=await page.evaluate(isNative=>({q:window.observation,save:isNative?null:JSON.parse(localStorage.getItem('ludo-arena-save')).engine,
   face:document.querySelector('.dice-3d-stage')?.getAttribute('aria-label'),pips:[...document.querySelectorAll('.dice-cube .cube-face')].slice(0,6).map(e=>e.querySelectorAll('i.visible').length)}),native);
  if(native)r.save=checkpoint().engine;
  const outcome={displayByPlayer:(native?checkpoint():await page.evaluate(()=>JSON.parse(localStorage.getItem('ludo-arena-save')))).presentation.diceDisplayByPlayer, name,dice:face,choices,tokens:r.save.players.map(p=>p.tokens),rank:r.save.ranking,stats:r.save.stats,q:r.q,shown:r.face,pips:r.pips,was:save.engine.players[0].tokens[0]};
  if(session){
   const after=await metrics();
   const deltas=['ScriptDuration','LayoutDuration','RecalcStyleDuration','TaskDuration','JSHeapUsedSize','Nodes','JSEventListeners'];
   outcome.cdp=Object.fromEntries(deltas.map(k=>[k,after[k]-before[k]]));
   await session.detach();
  }
  report.actions.push(outcome);
  if(name==='winner')await page.locator('.rank-banner-stage,.winner-card,.rank-emblem-box').first().waitFor();
 }
 assert.equal(report.errors.length,0);report.status='PASS';
}catch(e){report.surface=page ? await page.locator('body').innerText().catch(()=>null) : null;report.error=e.message;process.exitCode=1;}finally{writeFileSync(output,JSON.stringify(report,null,2));await browser?.close();if(native&&priorAirplane!==undefined){adb(['forward','--remove','tcp:'+port]);adb(['shell','cmd','connectivity','airplane-mode',priorAirplane==='1'?'enable':'disable']);}server.close();}
