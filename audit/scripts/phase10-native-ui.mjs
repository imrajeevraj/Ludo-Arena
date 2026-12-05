import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const sdk=process.env.ANDROID_HOME||path.join(process.env.LOCALAPPDATA,'Android','Sdk');
const bin=path.join(sdk,'platform-tools','adb.exe');
const serial=process.env.ANDROID_SERIAL||'emulator-5554';
assert.match(serial,/^emulator-\d+$/);
const adb=(...args)=>execFileSync(bin,['-s',serial,...args],{encoding:'utf8',timeout:45000}).trim();
assert.match(adb('emu','avd','name'),/LudoArena_API36_Phone/);
const output=path.resolve(process.env.LUDO_QA_EVIDENCE??'audit/phase-10-ui-refinement/evidence/native-ui');
const layoutOnly=process.argv.includes('--layout-only');
const viewportMatrix=process.argv.includes('--native-viewports');
const retryViewports=viewportMatrix&&process.argv.includes('--retry-viewports');
const phase10b=process.argv.includes('--phase10b');
const viewports=[[320,568],[360,640],[360,800],[390,844],[412,915],[600,960],[768,1024],[1024,768],
 [1280,720],[568,320],[844,390],[800,800]];
mkdirSync(output,{recursive:true});

function setViewport([width,height]){
 const landscape=width>height;
 adb('shell','wm','size',`${landscape?height:width}x${landscape?width:height}`);
 adb('shell','wm','user-rotation','lock',landscape?'1':'0');
}

async function checkViewports(page,n,report,sizes){
 for(const [width,height] of sizes){
  if(!retryViewports)setViewport([width,height]);
  try{
   await page.waitForFunction(([w,h])=>Math.abs(innerWidth-w)<=1&&Math.abs(innerHeight-h)<=1,
    [width,height],{polling:250,timeout:retryViewports?16000:8000});
   const layout=await page.evaluate(()=>{
    const board=document.querySelector('.radial-field,app-ludo-board .board')?.getBoundingClientRect();
    const button=document.querySelector('button.dice-3d-stage:enabled');
    const die=button?.getBoundingClientRect();
    const contained=rect=>Boolean(rect&&rect.width>0&&rect.height>0&&rect.left>=-1&&rect.top>=-1&&
      rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1);
    return {width:innerWidth,height:innerHeight,density:devicePixelRatio,
     overflow:document.documentElement.scrollWidth>innerWidth+1,boardInside:contained(board),dieInside:contained(die),
     dieReceivesTouches:Boolean(die&&button.contains(document.elementFromPoint(die.x+die.width/2,die.y+die.height/2)))};
   });
   report.viewports.push({n,requested:[width,height],...layout,pass:!layout.overflow&&layout.boardInside&&
    layout.dieInside&&layout.dieReceivesTouches});
  }catch(error){
   const observed=await Promise.race([
    page.evaluate(()=>({width:innerWidth,height:innerHeight,density:devicePixelRatio,
     screenWidth:screen.width,screenHeight:screen.height,hidden:document.hidden})).catch(()=>null),
    new Promise(resolve=>setTimeout(resolve,3000,null))
   ]);
   report.viewports.push({n,requested:[width,height],pass:false,error:error.message,observed});
  }
 }
}

for(const edition of ['personal','commercial']){
 const pkg='com.smvmsoftware.ludoarena'+(edition==='commercial'?'.commercial':'');
 const title=edition[0].toUpperCase()+edition.slice(1);
 const apk=phase10b ? path.resolve('dist/phase-10B/android/Ludo-Arena-'+title+'-Refined.apk')
  : path.resolve('dist/android/Ludo-Arena-'+title+'-UI-Refined.apk');
 const report={edition,counts:[],errors:[],status:'INCOMPLETE'};
 const receipt=path.join(output,edition+'.json');
 const saveReceipt=()=>writeFileSync(receipt,JSON.stringify(report,null,2));
 const port=9478;
 const prior=adb('shell','settings','get','global','airplane_mode_on');
 const original=viewportMatrix?{
  size:adb('shell','wm','size').match(/Override size: (\d+x\d+)/)?.[1]??'reset',
  density:adb('shell','wm','density').match(/Override density: (\d+)/)?.[1]??'reset',
  rotation:adb('shell','wm','user-rotation').split(' ')
 }:null;
 let browser,recording=false;
 try{
  adb('install','-r',apk);
  const installed=adb('shell','pm','path',pkg).replace('package:','');
  report.installedSha256=adb('shell','sha256sum',installed).split(/\s+/)[0];
  assert.equal(report.installedSha256,createHash('sha256').update(readFileSync(apk)).digest('hex'));
  adb('shell','cmd','connectivity','airplane-mode','enable');
  if(viewportMatrix){
   report.viewports=[];
   if(retryViewports){
    const previous=JSON.parse(readFileSync(receipt));
    assert.equal(previous.installedSha256,report.installedSha256);
    report.viewports=previous.viewports.filter(entry=>entry.width>0);
   }
   adb('shell','wm','density','160');
  }
  const counts=[2,3,4,5,6,7,8];
  const pending=(n,sizes)=>sizes.filter(([width,height])=>!report.viewports.some(entry=>
   entry.n===n&&entry.requested[0]===width&&entry.requested[1]===height));
  const cases=retryViewports
   ? viewports.flatMap(size=>counts.filter(n=>pending(n,[size]).length).map(n=>({n,sizes:[size]})))
   : counts.map(n=>({n,sizes:viewports}));
  let configured;
  for(const {n,sizes} of cases){
   const reuseActivity=retryViewports&&configured===sizes[0]&&browser;
   if(retryViewports&&configured!==sizes[0]){
    await browser?.close();
    browser=null;
    adb('shell','am','force-stop',pkg);
    setViewport(sizes[0]);
    configured=sizes[0];
   }
   // This runner operates only on the session's read-only QA AVD.
   if(!reuseActivity){
    adb('shell','pm','clear',pkg);
    adb('shell','am','start','-W','-n',pkg+'/com.smvmsoftware.ludoarena.MainActivity');
    const pid=adb('shell','pidof',pkg);
    adb('forward','tcp:'+port,'localabstract:webview_devtools_remote_'+pid);
   }
   for(let i=0;i<40&&!browser;i++){
    try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1800});}catch{await new Promise(r=>setTimeout(r,200));}
   }
   const page=browser.contexts()[0].pages()[0];
   if(reuseActivity){
    await page.getByRole('button',{name:'New game',exact:true}).click();
   }else{
    page.on('pageerror',e=>report.errors.push(e.message));
    await page.locator('.home-screen').waitFor();
   }
   if(n===2 && !layoutOnly){
    await page.getByRole('button',{name:'How to play',exact:true}).first().click();
    await page.screenshot({path:path.join(output,edition+'-rules.png')});
    await page.locator('.modal-close').click();
    await page.locator('.home-links button').last().click();
    await page.locator('.career-screen').waitFor();
    await page.locator('.career-card input').fill('Arena QA');
    await page.locator('.career-card button[type=submit]').click();
    await page.locator('#profile-title').waitFor();
    await page.screenshot({path:path.join(output,edition+'-profile.png')});
    await page.getByRole('button',{name:'Match history',exact:true}).click();
    await page.screenshot({path:path.join(output,edition+'-history.png')});
    await page.locator('.career-header button').click();
    await page.getByRole('button',{name:'Game settings',exact:true}).first().click();
    await page.screenshot({path:path.join(output,edition+'-settings.png')});
    await page.locator('.modal-close').click();
   }
   if(!reuseActivity)await page.locator('.home-actions button').first().click();
   await page.locator('[name=playerCount]').selectOption(String(n));
   if(n===7&&!viewportMatrix)await page.screenshot({path:path.join(output,edition+'-setup.png')});
   await page.locator('.start-game-btn').click();
   if(reuseActivity)await page.getByRole('button',{name:'Replace & Start',exact:true}).click();
   await page.locator(n<=4?'app-ludo-board':'app-radial-board').waitFor();
   const button=page.locator('button.dice-3d-stage:enabled').first();
   await button.waitFor();
   if(viewportMatrix){
    await checkViewports(page,n,report,sizes);
    saveReceipt();
    if(!retryViewports){await browser.close();browser=null;}
    continue;
   }
   if(n===5 && !layoutOnly){
    adb('emu','screenrecord','start','--size','540x1200','--fps','30','--time-limit','30',path.join(output,edition+'-gameplay.webm'));
    recording=true;
   }
   const stats=await page.evaluate(()=>({
    cubes:[...document.querySelector('.dice-cube').querySelectorAll('.cube-face')].map(f=>f.querySelectorAll('i.visible').length),
    width:innerWidth,height:innerHeight,overflows:document.documentElement.scrollWidth>innerWidth,
    pips:document.querySelector('.dice-cube').querySelectorAll('i').length,
    webview:navigator.userAgent,
    boardRect:document.querySelector('.radial-field,app-ludo-board .board').getBoundingClientRect().toJSON(),
    diceRect:document.querySelector('button.dice-3d-stage:enabled').getBoundingClientRect().toJSON()
   }));
   assert.deepEqual(stats.cubes,[1,2,3,4,5,6]);assert.equal(stats.pips,21);assert.equal(stats.overflows,false);
   if(!layoutOnly) await button.click();
   if(n===5 && !layoutOnly){
    for(let i=0;i<6;i++){
     await page.waitForFunction(()=>!!document.querySelector('.move-choice,button.dice-3d-stage:enabled'));
     const choice=page.locator('.move-choice').first();
     if(await choice.isVisible()) await choice.click(); else await button.click();
    }
    await page.waitForTimeout(1400);
    adb('emu','screenrecord','stop');recording=false;
   }
   await page.screenshot({path:path.join(output,edition+'-'+n+'.png')});
   report.counts.push({n,...stats});
   await browser.close();browser=null;
  }
  assert.equal(report.errors.length,0);report.status='PASS';
  if(viewportMatrix){
   assert.equal(report.viewports.length,viewports.length*7);
   assert.ok(report.viewports.every(entry=>entry.pass),'One or more Android viewport checks failed');
  }
 }catch(e){report.errors.push(e.message);process.exitCode=1;}finally{
  if(report.errors.length)report.status='FAIL';
  try{
   if(recording){try{adb('emu','screenrecord','stop')}catch{}}
   await browser?.close();
   adb('forward','--remove','tcp:'+port);
   if(original){
    adb('shell','wm','size',original.size);
    adb('shell','wm','density',original.density);
    adb('shell','wm','user-rotation',...original.rotation);
   }
  }catch(error){
   report.errors.push(error.message);
   report.status='FAIL';
   process.exitCode=1;
  }finally{
   saveReceipt();
   adb('shell','cmd','connectivity','airplane-mode',prior==='1'?'enable':'disable');
  }
 }
}
