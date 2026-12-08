import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {NakamaSession,resultData} from '../integration/nakama-adapter.mjs';
import {config,origin,mode} from '../integration/nakama-config.mjs';

const href='https://game.example/';
const game={result:'win',season:'winter',points:12850,kills:24,early:1,bossDefeated:false,bossSealed:false,hp:[100,85,75,90],
  seals:['Ori','Ori','Tau','Gem'],missed:new Set(['Vir','Psc']),links:[{id:'Ori',exposed:true},{id:'Ori',exposed:true},{id:'Tau',exposed:true},{id:'Gem',exposed:true},{id:'Vir',exposed:true},{id:'Psc',exposed:true},{id:'And',exposed:false}]};
const launch=(change={})=>href+'#'+new URLSearchParams({bbs:origin,session_id:'a'.repeat(48),ticket:'b'.repeat(64),game_id:'4',
  game_code:config.gameCode,game_version:config.gameVersion,protocol_version:'1',...change});
function browser(t,url,fetch){
  t.mock.method(globalThis,'fetch',fetch);
  Object.defineProperty(globalThis,'location',{value:{href:url,origin:new URL(url).origin},configurable:true});
  Object.defineProperty(globalThis,'history',{value:{replaceState(_,_title,path){globalThis.location.href=new URL(path,href).href;}},configurable:true});
}
test('Official SDK bytes, identity and registration template match',async()=>{
  const sdk=await readFile(new URL('../integration/nakama-sdk.js',import.meta.url));
  assert.equal(createHash('sha256').update(sdk).digest('hex'),'269eeab64de490bc802639a7f17fd6e1cde3bc4308e52b287ac5690e0362b358');
  const file=await readFile(new URL('../game.json.template',import.meta.url),'utf8'),reg=JSON.parse(file);
  assert.equal(reg.code,config.gameCode);assert.equal(reg.game_version,config.gameVersion);assert.deepEqual(reg.criteria.allowed_modes,[mode]);assert.ok(Buffer.byteLength(file)<32768);
});
test('Results deduplicate seals and count only warned targets; defeats complete a play, not the course',()=>{
  for(const [outcome,seconds,seals,hp,qualifies] of [
    ['win',180,game.seals,game.hp,true],['win',180,['Ori'],game.hp,true],['win',180,[],game.hp,false],
    ['loss',150,game.seals,[100,0,85,90],false],['win',90,['Ori','Tau'],game.hp,false],['complete',180,game.seals,game.hp,true]
  ]){
    const r=resultData({...game,result:outcome,seals,hp},seconds);
    assert.equal(r.completed,true);assert.equal(r.metadata.target_units,5);assert.equal(r.metadata.completed_units,new Set(seals).size);
    assert.equal(r.metadata.course_completed,outcome!=='loss');assert.equal(r.mode,'survival');assert.equal(r.correct_count,0);
    // Fixture for the initial server criteria; production uses only the receipt.
    assert.equal(r.duration_seconds>=120&&r.metadata.completed_units>=1&&r.metadata.course_completed,qualifies);
  }
  assert.equal(resultData({...game,result:null},170),null);
});
test('Standalone and invalid launches never contact the BBS',async t=>{
  browser(t,href,()=>assert.fail('Unexpected fetch'));
  const standalone=new NakamaSession();assert.equal(standalone.available,false);assert.equal(await standalone.begin(),false);
  for(const change of [{game_version:'0.9.0'},{bbs:'https://foreign.example'},{ticket:'bad'}]){
    location.href=launch(change);const link=new NakamaSession();assert.equal(link.problem,true);
    assert.equal(location.href,href);await link.report();link.abandon();assert.equal(link.available,false);
  }
});
test('Real SDK through mocked HTTP: begin once, retry identical body, retain test receipt',async t=>{
  const calls=[];
  browser(t,launch(),async (url,req)=>{
    calls.push({url,body:req.body,headers:req.headers});
    assert.equal(req.cache,'no-store');assert.equal(req.credentials,'omit');
    if(url.endsWith('/start'))return Response.json({token:'c'.repeat(64)});
    if(calls.length===2)throw Object.assign(Error(),{name:'TimeoutError'});
    return Response.json({ok:true,verification:'client_reported',test:true,reward_eligible:false,replayed:true});
  });
  const link=new NakamaSession();assert.equal(link.ready,true);assert.equal(calls.length,0);assert.equal(location.href,href);
  assert.deepEqual(await Promise.all([link.begin(),link.begin()]),[true,false]);assert.equal(calls.length,1);
  link.capture(game,180);const original=link.snapshot;const first=link.report();await link.report();await first;
  assert.equal(link.retryable,true);link.capture({...game,points:42},240);
  assert.equal(link.snapshot,original);await link.report();assert.equal(link.receipt.test,true);
  assert.equal(calls[1].body,calls[2].body);assert.equal(JSON.parse(calls[2].body).game_version,'1.0.0');
  assert.equal(link.returnUrl,origin+'/');await link.report();assert.equal(calls.length,3);
});
test('Expired completion, start network failure and abandoned run',async t=>{
  let status=0,calls=0;
  browser(t,launch(),async url=>{calls++;if(status===0)throw Error('offline');
    if(url.endsWith('/start'))return Response.json({token:'c'.repeat(64)});
    return Response.json({}, {status:410});});
  const lost=new NakamaSession();assert.equal(await lost.begin(),false);assert.equal(lost.problem,true);await lost.begin();assert.equal(calls,1);
  status=1;location.href=launch();const expired=new NakamaSession();await expired.begin();expired.capture(game,180);await expired.report();
  assert.equal(expired.status,'expired');assert.equal(expired.retryable,false);
  location.href=launch();const abandoned=new NakamaSession();await abandoned.begin();abandoned.abandon();abandoned.capture(game,180);await abandoned.report();assert.equal(calls,4);
});
