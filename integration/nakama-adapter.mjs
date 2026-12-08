import {NakamaGame} from './nakama-sdk.js';
import {config,origin,mode} from './nakama-config.mjs';
const outcomes={complete:'perfect-victory',win:'victory',loss:'defeat'};
const integer=(n,max)=>Number.isFinite(n)?Math.min(max,Math.max(0,Math.floor(n))):0;
export function resultData(game,seconds){
  if(!Object.hasOwn(outcomes,game.result))return null;
  const sealed=new Set(game.seals);
  const metadata=Object.freeze({
    completed_units:integer(sealed.size,10000),
    target_units:integer(new Set(game.links.filter(c=>c.exposed).map(c=>c.id)).size,10000),
    course_completed:game.result!=='loss'&&game.hp.every(h=>h>0),
    season:game.season,outcome:outcomes[game.result],
    enemies_defeated:integer(game.kills,10000),sealed_constellations:integer(sealed.size,10000),
    preemptive_seals:integer(game.early,10000),
    unsealed_set_constellations:integer([...game.missed].filter(id=>!sealed.has(id)).length,10000),
    boss_defeated:Boolean(game.bossDefeated),boss_sealed:Boolean(game.bossSealed),
    tower_hp:Object.freeze(Object.fromEntries(['north','east','south','west'].map((d,i)=>[d,integer(game.hp[i],100)])))
  });
  if(!['spring','summer','autumn','winter'].includes(metadata.season)||new TextEncoder().encode(JSON.stringify(metadata)).length>2048)throw Error('Invalid result metadata');
  return Object.freeze({completed:true,score:integer(game.points,100000000),question_count:0,correct_count:0,incorrect_count:0,
    duration_seconds:integer(seconds,10000),difficulty:'normal',mode,metadata});
}
export class NakamaSession {
  constructor(init=()=>NakamaGame.init(config)){
    this.status='idle';
    try{this.sdk=init();}catch{this.status='initial-error';}
  }
  get ready(){return this.sdk?.state==='ready'&&this.status==='idle';}
  get problem(){return ['initial-error','start-error','start-expired'].includes(this.status);}
  get available(){return this.problem||Boolean(this.sdk?.isLinked);}
  get returnUrl(){return this.sdk?.getReturnUrl()||(this.problem?origin+'/':null);}
  async begin(){
    if(!this.ready)return false;
    this.status='starting';
    try{await this.sdk.start();this.status='playing';return true;}
    catch{this.status=this.sdk.state==='expired'?'start-expired':'start-error';return false;}
  }
  capture(game,seconds){
    if(this.status!=='playing')return;
    this.snapshot=resultData(game,seconds);
    if(this.snapshot)this.status='pending';
  }
  get retryable(){return this.status==='retry'&&this.sdk?.state==='started';}
  async report(){
    if(this.status!=='pending'&&!this.retryable)return;
    this.status='reporting';
    const sdk=this.sdk;
    try{
      const receipt=await sdk.complete(this.snapshot);
      if(this.sdk!==sdk)return;
      this.receipt=receipt;
      this.status=this.receipt?.ok===true?'recorded':'rejected';
    }catch(e){
      if(this.sdk!==sdk)return;
      this.status=sdk.state==='expired'?'expired':e.retryable===true&&this.sdk.state==='started'?'retry':'rejected';
    }
  }
  abandon(){this.sdk=null;this.snapshot=null;this.receipt=null;this.status='idle';}
}
