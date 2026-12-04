import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const sdk=process.env.ANDROID_HOME||path.join(process.env.LOCALAPPDATA,'Android','Sdk');
const bin=path.join(sdk,'platform-tools','adb.exe');
const serial=process.env.ANDROID_SERIAL||'emulator-5554';
assert.match(serial,/^emulator-\d+$/);
const adb=(...args)=>execFileSync(bin,['-s',serial,...args],{encoding:'utf8',timeout:45000}).trim();
assert.match(adb('emu','avd','name'),/LudoArena_API36_Phone/);
const output=path.resolve('audit/phase-10-ui-refinement/evidence/native-ui');
mkdirSync(output,{recursive:true});
for(const edition of ['personal','commercial']){
 const pkg='com.smvmsoftware.ludoarena'+(edition==='commercial'?'.commercial':'');
 const title=edition[0].toUpperCase()+edition.slice(1);
 const apk=path.resolve('dist/android/Ludo-Arena-'+title+'-UI-Refined.apk');
 const report={edition,counts:[],errors:[],status:'INCOMPLETE'};
 const port=9478;
 const prior=adb('shell','settings','get','global','airplane_mode_on');
 let browser,recording=false;
 try{
  adb('install','-r',apk);
  adb('shell','cmd','connectivity','airplane-mode','enable');
  for(let n=2;n<=8;n++){
   // This runner operates only on the session's read-only QA AVD.
   adb('shell','pm','clear',pkg);
   adb('shell','am','start','-W','-n',pkg+'/com.smvmsoftware.ludoarena.MainActivity');
   const pid=adb('shell','pidof',pkg);
   adb('forward','tcp:'+port,'localabstract:webview_devtools_remote_'+pid);
   for(let i=0;i<40&&!browser;i++){
    try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1800});}catch{await new Promise(r=>setTimeout(r,200));}
   }
   const page=browser.contexts()[0].pages()[0];
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.locator('.home-screen').waitFor();
   if(n===2){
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
   await page.locator('.home-actions button').first().click();
   await page.locator('[name=playerCount]').selectOption(String(n));
   if(n===7)await page.screenshot({path:path.join(output,edition+'-setup.png')});
   await page.locator('.start-game-btn').click();
   await page.locator(n<=4?'app-ludo-board':'app-radial-board').waitFor();
   const button=page.locator('button.dice-3d-stage:enabled').first();
   await button.waitFor();
   if(n===5){
    adb('emu','screenrecord','start','--size','540x1200','--fps','30','--time-limit','30',path.join(output,edition+'-gameplay.webm'));
    recording=true;
   }
   const stats=await page.evaluate(()=>({
    cubes:[...document.querySelector('.dice-cube').querySelectorAll('.cube-face')].map(f=>f.querySelectorAll('i.visible').length),
    width:innerWidth,height:innerHeight,overflows:document.documentElement.scrollWidth>innerWidth,
    pips:document.querySelector('.dice-cube').querySelectorAll('i').length,
    webview:navigator.userAgent
   }));
   assert.deepEqual(stats.cubes,[1,2,3,4,5,6]);assert.equal(stats.pips,21);assert.equal(stats.overflows,false);
   await button.click();
   if(n===5){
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
 }catch(e){report.errors.push(e.message);process.exitCode=1;}finally{
  if(recording){try{adb('emu','screenrecord','stop')}catch{}}
  await browser?.close();
  adb('forward','--remove','tcp:'+port);
  adb('shell','cmd','connectivity','airplane-mode',prior==='1'?'enable':'disable');
  writeFileSync(path.join(output,edition+'.json'),JSON.stringify(report,null,2));
 }
}
