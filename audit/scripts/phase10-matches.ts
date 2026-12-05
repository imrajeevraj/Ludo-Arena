import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { GameEngine } from '../../src/app/core/engine/game-engine';
import { boardTypeForPlayerCount,colorsForBoardType,Player } from '../../src/app/core/models/game.models';
let seed=410;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const results=[];
for(let count=2;count<=8;count++){
 const board=boardTypeForPlayerCount(count);
 const colors=colorsForBoardType(board);
 const totals={count,board,games:0,rolls:0,moves:0,captures:0,home:0,forfeits:0,releases:0};
 for(let match=0;match<100;match++){
  const engine=new GameEngine(3,true,'traditional-v2',board);
  const players:Player[]=Array.from({length:count},(_,i)=>({id:i+1,name:'QA '+i,color:colors[i],type:'human',tokens:[-1,-1,-1,-1],finished:0,captured:0}));
  engine.start(players,board);
  let steps=0;
  while(engine.phase!=='GAME_OVER'){
   assert.ok(++steps<20000);
   if(count>2 && match%4===0 && steps===25){assert.ok(engine.forfeitPlayer(engine.currentPlayer.id).ok);totals.forfeits++;continue;}
   const player=engine.currentPlayer;
   assert.ok(engine.isPlayerActiveEligible(player));
   const face=1+Math.floor(random()*6);
   totals.rolls++;
   if(engine.evaluateRoll(face)!=='SELECTING_TOKEN')continue;
   const legal=engine.legalMoves(face);
   const automatic=engine.automaticToken();
   const token=automatic??legal[Math.floor(random()*legal.length)];
   const start=player.tokens[token];
   const path=engine.getStepCoordinates(player.color,start,face);
   const captured=engine.previewCaptures(token,face,player);
   const outcome=engine.move(token,face,automatic===undefined?'human':'automatic');
   assert.equal(player.tokens[token],start<0?0:start+face);
   assert.equal(path.length,start<0?1:face);
   assert.equal(outcome.captures,captured.length);
   assert.equal(outcome.finished,player.tokens[token]===engine.route.finish);
   engine.resolveTurn(face,outcome.captures,outcome.finished);
   totals.moves++;totals.captures+=outcome.captures;totals.releases+=Number(start<0);totals.home+=Number(outcome.finished);
  }
  assert.equal(new Set(engine.ranking).size,engine.ranking.length);
  assert.ok(engine.ranking.length>=count-2);
  totals.games++;
 }
 results.push(totals);
}
writeFileSync(process.argv[2] ?? 'audit/phase-10-ui-refinement/evidence/engine-matches.json',JSON.stringify(results,null,2));
