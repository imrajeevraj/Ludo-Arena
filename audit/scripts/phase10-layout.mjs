import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync,existsSync,writeFileSync,mkdirSync } from 'node:fs';
import path from 'node:path';
import {waitForPrecache} from '../../scripts/release/wait-for-precache.mjs';
const [site,output]=process.argv.slice(2);
const offline=process.argv.includes('--offline');
const root=path.resolve(site);
mkdirSync(output,{recursive:true});
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer((req,res)=>{
 const route=new URL(req.url,'http://localhost').pathname;
 const file=path.resolve(root,'.'+(route==='/'?'/index.html':route));
 if(!file.startsWith(root+path.sep)||!existsSync(file))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(readFileSync(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({ channel: process.env.LUDO_QA_CHROMIUM_CHANNEL });
const sizes=[[320,568],[360,640],[360,800],[390,844],[412,915],[600,960],[768,1024],[1024,768],[1280,720],[1366,768],[1920,1080],[2560,1440],[568,320],[844,390],[800,800]];
const rows=[];
try{
 for(let n=2;n<=8;n++){
  const context=await browser.newContext({reducedMotion:'reduce'});
  const page=await context.newPage();
  page.on('pageerror', e=>console.error(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  if(offline){
   await page.locator('.home-screen').waitFor();
   await page.getByRole('button',{name:'Career',exact:true}).click();
   await page.locator('.career-header button').click();
   const routes=Object.keys(JSON.parse(readFileSync(path.join(root,'ngsw.json'))).hashTable);
   await waitForPrecache(page,routes);
   await page.context().setOffline(true);
   await page.reload();
   await page.locator('.home-screen').waitFor();
  }
  await page.locator('.home-actions > button:first-child').click();
  await page.locator('[name=playerCount]').selectOption(String(n));
  await page.locator('.start-game-btn').click();
  await page.locator(n<=4?'app-ludo-board':'app-radial-board').waitFor();
  await page.locator('button.dice-3d-stage:enabled').first().waitFor();
  for(const [width,height] of sizes){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const initial=await page.locator('.radial-field,app-ludo-board .board').boundingBox();
   await page.waitForTimeout(250);
   const result=await page.evaluate(()=>{
    const board=document.querySelector('.radial-field,app-ludo-board .board');
    const dice=[...document.querySelectorAll('button.dice-3d-stage')].find(el=>!el.disabled && el.getBoundingClientRect().width);
    const box=el=>{const r=el?.getBoundingClientRect();return r?{x:r.x,y:r.y,w:r.width,h:r.height}:null};
    return {board:box(board),dice:box(dice),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
     clippedDefaultNames:[...document.querySelectorAll('.pod-name')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).length,
     cubeNodes:document.querySelector('.dice-cube')?.querySelectorAll('i').length, errors:document.querySelectorAll('.error-banner').length};
   });
   rows.push({n,width,height,offline,initial,...result});
   if(n===5 && width===800)await page.screenshot({path:path.join(output,'five-at-800.png')});
  }
  await context.close();
 }
}finally{
 writeFileSync(path.join(output,'matrix.json'),JSON.stringify(rows,null,2));await browser.close();server.close();
}
