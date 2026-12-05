import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright-core';

const sdk=process.env.ANDROID_HOME??path.join(process.env.LOCALAPPDATA,'Android','Sdk');
const executable=path.join(sdk,'platform-tools','adb.exe');
const serial=process.env.ANDROID_SERIAL??'emulator-5554';
assert.match(serial,/^emulator-\d+$/);
const adb=(...args)=>execFileSync(executable,['-s',serial,...args],{encoding:'utf8',timeout:45000}).trim();
assert.match(adb('emu','avd','name'),/^LudoArena_API36_Phone\b/);
const output=process.env.LUDO_QA_EVIDENCE??'audit/phase-10-ui-refinement/evidence/native-matches';
mkdirSync(output,{recursive:true});
const priorAirplane=adb('shell','settings','get','global','airplane_mode_on');
try {
 adb('shell','cmd','connectivity','airplane-mode','enable');
 for(const edition of ['personal','commercial']){
  const title=edition[0].toUpperCase()+edition.slice(1);
  const apk=process.argv.includes('--phase10b')
   ? path.resolve('dist/phase-10B/android/Ludo-Arena-'+title+'-Refined.apk')
   : path.resolve('dist/android/Ludo-Arena-'+title+'-UI-Refined.apk');
  const pkg='com.smvmsoftware.ludoarena'+(edition==='commercial'?'.commercial':'');
  adb('install','-r',apk);
  const installed=adb('shell','pm','path',pkg).replace(/^package:/,'');
  const installedSha256=adb('shell','sha256sum',installed).split(' ')[0];
  assert.equal(installedSha256,createHash('sha256').update(readFileSync(apk)).digest('hex'));
  const port=9492;
  const counts=process.argv.includes('--extended') ? [2,7,8] : [2,5,7];
  for(const count of counts){
   const report={edition,count,installedSha256,visualQuality:'REDUCED_MOTION',offline:true,status:'FAIL',pageErrors:[]};
   const save=()=>JSON.parse(adb('shell','run-as',pkg,'cat','files/ludo-arena-checkpoints/ludo-arena-save.json'));
   const receipt=path.join(output,edition+'-'+count+'.json');
   let browser;
   try{
    adb('shell','pm','clear',pkg);
    adb('shell','am','start','-W','-n',pkg+'/com.smvmsoftware.ludoarena.MainActivity');
    const pid=adb('shell','pidof',pkg);
    adb('forward','tcp:'+port,'localabstract:webview_devtools_remote_'+pid);
    for(let i=0;i<30&&!browser;i++){
     try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1500});}catch{await wait(300);}
    }
    assert.ok(browser,'WebView CDP did not connect');
    const page=browser.contexts()[0].pages().find(p=>p.url().startsWith('https://localhost'));
    page.on('pageerror',e=>report.pageErrors.push(e.message));
    await page.locator('.home-screen').waitFor();
    await page.getByRole('button',{name:'Game settings',exact:true}).first().click();
    await page.selectOption('[name=visualQuality]','REDUCED_MOTION');
    await page.locator('.modal-close').click();
    await page.locator('.home-actions button').first().click();
    await page.selectOption('[name=playerCount]',String(count));
    await page.locator('.start-game-btn').click();
    await page.locator('button.dice-3d-stage:enabled').first().waitFor();
    const initial=save();
    assert.equal(initial.engine.players.length,count);
    assert.equal(initial.engine.stats.totalRolls,0);
    assert.ok(initial.engine.players.every(p=>p.tokens.every(t=>t===-1)));
    const started=Date.now();
    await page.evaluate(()=>{
     function act(){
      if(document.querySelector('.winner-card'))return;
      const legal=document.querySelector('.move-choice:not(:disabled)');
      const dice=[...document.querySelectorAll('button.dice-3d-stage:not(:disabled)')].find(b=>b.getBoundingClientRect().width>0);
      (legal??dice)?.click();
      requestAnimationFrame(act);
     }
     requestAnimationFrame(act);
    });
    let final,latest,latestProgress=Date.now();
    while(Date.now()-started<25*60*1000){
     await wait(2000);
     const snapshot=save();
     assert.equal(snapshot.sessionId,initial.sessionId);
     if(latest!==snapshot.engine.stats.totalRolls){latest=snapshot.engine.stats.totalRolls;latestProgress=Date.now();}
     if(snapshot.engine.phase==='GAME_OVER'){final=snapshot;break;}
     assert.ok(Date.now()-latestProgress<45_000,'No authoritative roll progress');
    }
    assert.ok(final,'Match exceeded the test budget');
    await page.locator('.winner-card').waitFor();
    assert.equal(new Set(final.engine.ranking).size,count);
    assert.equal(final.engine.players.filter(p=>p.finished===4).length,count-1);
    assert.equal(adb('shell','settings','get','global','airplane_mode_on'),'1');
    assert.equal(adb('shell','pidof',pkg),pid);
    assert.deepEqual(report.pageErrors,[]);
    await page.screenshot({path:path.join(output,edition+'-'+count+'.jpg'),quality:75});
    Object.assign(report,{status:'PASS',board:final.configuration.boardId,stats:final.engine.stats,ranking:final.engine.ranking,durationMs:Date.now()-started});
   }catch(error){
    report.error=error.message;
    process.exitCode=1;
   }finally{
    writeFileSync(receipt,JSON.stringify(report,null,2)+'\n');
    console.log(edition,count,report.status,report.stats?.totalRolls,report.durationMs,report.error);
    await browser?.close();
    adb('forward','--remove','tcp:'+port);
   }
  }
 }
}finally{adb('shell','cmd','connectivity','airplane-mode',priorAirplane==='1'?'enable':'disable');}
