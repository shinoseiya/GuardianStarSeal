import {config, seasons, blessings, events} from './config.mjs';
import {alignment, angular, basis, center, clamp, delta, horizontal, lerp, night, rad, sun, vec, wrap, project} from './astronomy.mjs';
import {Sky, constellations} from './catalog.mjs';

export const directions=['北','東','南','西'];
export const activeStates=['warning','flying','grace'];
export const canSeal=c=>!c.sunken&&(c.state==='grace'||(c.state==='warning'&&!c.boss));
export const towerStage=hp=>{
  const stage=config.tower.stages.findIndex(n=>hp>=n);
  return stage<0?config.tower.stages.length:stage;
};
export const hudDirection=yaw=>['北','北東','東','南東','南','南西','西','北西'][Math.round(yaw/45)%8];
export const towerPosition=(i,height=config.tower.gem)=>vec(i*90,0).map((v,j)=>j===1?height-config.eye:v*config.tower.distance);
export const enemyPath=(e,t)=>e.from.map((v,i)=>lerp(v,e.to[i],t)+e.curve[i]*Math.sin(Math.PI*t));
export const elevationLimit=Math.sin(1.4*rad);
export const raisedAmount=pitch=>clamp((pitch+2)/14,0,1);
export const towerTarget=(az,hp)=>{
  const nearest=Math.round(az/90)%4;
  const base=Math.abs(delta(az,nearest*90));
  let target=nearest, best=base;
  for(const i of [(nearest+1)%4,(nearest+3)%4]){
    const d=Math.abs(delta(az,i*90));
    if(d-base>config.tower.influence)continue;
    const adjusted=d-config.tower.influence*clamp((hp[nearest]-hp[i])/config.tower.max,0,1);
    if(adjusted<best){target=i;best=adjusted;}
  }
  return target;
};
export const bossStats=rate=>{
  const r=clamp(rate,0,1), b=config.boss;
  return { hp:Math.round(b.hp-b.hpReduction*r), dmg:Math.round(b.damage-b.damageReduction*r), size:lerp(4.1,2.65,r) };
};

export class Game {
  constructor(season, notify=()=>{}, rng=Math.random, duration=config.duration) {
    this.season=season;
    this.night=night(seasons[season].date);
    this.sky=new Sky(this.night.start);
    this.notify=notify;
    this.rng=rng;
    this.duration=duration;
    this.elapsed=0;
    this.hp=Array(4).fill(config.tower.max);
    this.yaw=90;
    this.pitch=2;
    this.nextWarning=config.firstWarning;
    this.being=[];
    this.seals=new Set();
    this.missed=new Set();
    this.acquired=new Map();
    this.effects=[];
    this.points=0;
    this.kills=0;
    this.early=0;
    this.bossRate=null;
    this.bossSealed=false;
    this.bossDefeated=false;
    this.event=null;
    this.eventSchedule=this.makeSchedule();
    this.lastShot=-Infinity;
    this.aperture=.58;
    this.lock=0;
    this.quality=0;
    this.lastSky=-1;
    this.links=Object.entries(constellations).map(([id,c])=>({...c,id,state:'clear',sunken:false,exposed:false,hold:0,kills:0}));
    this.updateSky();
    const opening=this.candidates(22).sort((a,b)=>this.openingWeight(a)-this.openingWeight(b))[0];
    this.opening=opening;
    if(opening)this.yaw=wrap(Math.round(horizontal(opening.center).az/90)*90);
  }
  get progress() { return clamp(this.elapsed/this.duration,0,1); }
  get ms() { return lerp(this.night.start,this.night.end,this.progress); }
  get dawn() { return clamp((horizontal(this.solar).alt+16)/15.17,0,1); }
  get ordinary() { return this.links.filter(c=>!c.boss); }
  get active() { return this.links.filter(c=>activeStates.includes(c.state)&&!c.sunken); }
  get rate() {
    const eligible=this.ordinary.filter(c=>c.exposed);
    return eligible.length ? eligible.filter(c=>c.state==='sealed').length/eligible.length : 0;
  }
  get enemies() { return this.links.flatMap(c=>c.enemy?[c.enemy]:[]); }
  updateSky() {
    this.sky.setTime(this.ms);
    this.solar=sun(this.ms);
    for(const c of this.links){
      c.vectors=c.core.map(id=>this.sky.get(id));
      c.center=center(c.vectors);
      const h=horizontal(c.center);
      c.template=basis(h.az,h.alt);
      c.shape=c.vectors.map(v=>project(v,c.template));
      c.visible=c.vectors.every(v=>v[1]>elevationLimit);
    }
  }
  openingWeight(c) {
    const {az,alt}=horizontal(c.center);
    return Math.abs(delta(az,Math.round(az/90)*90))*.64+Math.abs(alt-37)+Math.max(...c.shape.map(p=>Math.hypot(p.x,p.y)))*22;
  }
  nearFuture(c,seconds,margin=1.4) {
    const ms=lerp(this.night.start,this.night.end,clamp((this.elapsed+seconds)/this.duration,0,1));
    return this.sky.at(ms,c.core).every(v=>v[1]>Math.sin(margin*rad));
  }
  candidates(seconds=22) {
    return this.ordinary.filter(c=>{
      const alt=horizontal(c.center).alt;
      return c.state==='clear'&&c.visible&&alt>14&&alt<78&&this.nearFuture(c,seconds,4)
        && c.shape.every(p=>p&&Math.hypot(p.x,p.y)<Math.min(.44,this.aperture*.81));
    });
  }
  makeSchedule() {
    const [lo,hi]=config.eventCount,[start,end]=config.eventWindow;
    const count=lo+Math.floor(this.rng()*(hi-lo+1)), slack=end-start-(count-1)*config.eventGap;
    return Array.from({length:count},()=>this.rng()*slack).sort((a,b)=>a-b)
      .map((v,i)=>(start+v+i*config.eventGap)*this.duration/config.referenceDuration);
  }
  setView(yaw,pitch,aperture=this.aperture) {
    this.yaw=wrap(yaw);
    this.pitch=clamp(pitch,...config.pitchBounds);
    this.aperture=aperture;
  }
  warn(c,boss=false) {
    c.state='warning';
    c.exposed=true;
    c.until=this.elapsed+(boss?config.boss.warning:config.warning);
    this.notify(boss?'bossWarning':'warning',c);
  }
  spawn(c) {
    if(!c.visible){this.retire(c);return;}
    const index=towerTarget(horizontal(c.center).az,this.hp);
    const picked=config.enemies[Math.floor(this.rng()*config.enemies.length)];
    const type=c.boss?{...bossStats(this.bossRate),flight:config.boss.flight,color:config.boss.color,name:'大魔物'}:picked;
    const max=Math.round(type.hp*(this.event?.id==='frenzy'&&!c.boss?events.frenzy.health:1));
    const from=c.center.map(x=>x*196);
    const to=towerPosition(index);
    const side=vec(index*90+90,0);
    const sideShift=(this.rng()<.5?-1:1)*(c.boss?15:11);
    c.enemy={c,index,type,max,hp:max,from,to,curve:[side[0]*sideShift,8,side[2]*sideShift],position:from,t:0,hit:0};
    c.state='flying';
    c.hold=0;
    this.notify(c.boss?'bossSpawn':'spawn',c);
  }
  retire(c) {
    if(c.sunken||c.state==='sealed'||c.state==='clear')return;
    c.sunken=true;
    if(!c.boss)this.missed.add(c.id);
    if(!c.enemy)c.state='retired';
    this.notify('sunken',c);
  }
  resolve(e,defeated) {
    const {c,index,type}=e;
    c.enemy=null;
    if(!defeated){
      const before=this.hp[index];
      this.hp[index]=Math.max(0,before-Math.round(type.dmg*(1-this.effect('ward'))));
      this.notify('damage',{index,hp:this.hp[index],amount:Math.round(before-this.hp[index]),boss:Boolean(c.boss)});
      if(this.hp[index]===0){this.finish('loss');return;}
    } else {
      this.kills++;
      this.points+=c.boss?config.scores.bossKill:c.kills?config.scores.repeatKill:config.scores.kill;
      if(c.boss)this.bossDefeated=true;
      c.kills++;
      this.notify('kill',e);
    }
    if(c.sunken)c.state='retired';
    else if(c.boss&&!defeated)c.state='escaped';
    else {
      c.state='grace';
      const recovery=defeated?config.grace:config.impactGrace;
      c.until=c.boss?this.duration:this.elapsed+recovery+this.effect('grace');
      c.hold=0;
    }
  }
  effect(name) {
    let value=this.effects.filter(e=>e.key===name&&e.until>this.elapsed).reduce((a,e)=>a+e.value,0);
    if(name==='damage'&&this.event?.id==='blessing')value+=events.blessing.damage;
    return clamp(value,0,config.limits[name]??Infinity);
  }
  heal(i,value) { this.hp[i]=Math.min(config.tower.max,this.hp[i]+value); }
  bless(c,mul) {
    const b=blessings[c.id];
    if(!b||this.acquired.has(c.id))return;
    const [title,desc,kind,key,value,seconds]=b;
    this.acquired.set(c.id,b);
    if(key==='healOne')this.heal(this.hp.indexOf(Math.min(...this.hp)),value*mul);
    else if(key==='healAll')this.hp.forEach((_,i)=>this.heal(i,value*mul));
    else this.effects.push({title,desc,key,value:value*mul,until:kind==='timed'?this.elapsed+seconds:Infinity});
  }
  seal(c) {
    const early=c.state==='warning', resonance=this.event?.id==='resonance', mul=resonance?events.resonance.scale:1;
    const score=c.boss?config.scores.bossSeal:Math.round((config.scores.seal+(early?config.scores.early:0))*mul);
    c.state='sealed';
    c.hold=0;
    this.points+=score;
    if(early)this.early++;
    if(c.boss)this.bossSealed=true;
    else if(this.event&&!this.event.scored){this.points+=config.scores.event;this.event.scored=true;}
    this.seals.add(c.id);
    this.bless(c,mul);
    this.notify('seal',{c,score,blessing:blessings[c.id]});
  }
  pickTemplate() {
    const view=vec(this.yaw,this.pitch);
    return this.active.filter(c=>c.visible).map(c=>({c,angle:angular(c.center,view)}))
      .sort((a,b)=>a.angle-b.angle)[0]?.c;
  }
  match(dt) {
    const camera={yaw:this.yaw,pitch:this.pitch,view:basis(this.yaw,this.pitch)};
    this.selected=this.pickTemplate();
    this.lock=0;
    this.quality=0;
    for(const c of this.links) {
      if(c!==this.selected||!canSeal(c)||raisedAmount(this.pitch)<config.alignment.raised){c.hold=0;continue;}
      const a=alignment(c.vectors,c.shape,c.center,camera,this.aperture);
      this.quality=a.quality;
      if(a.ok){c.hold+=dt;c.wobbleUntil=this.elapsed+config.alignment.grace;}
      else if(this.elapsed>(c.wobbleUntil||0))c.hold=0;
      const needed=config.alignment.hold*(1-this.effect('hold'));
      this.lock=clamp(c.hold/needed,0,1);
      if(c.hold>=needed)this.seal(c);
    }
  }
  fire(point,targets) {
    if(this.result||this.elapsed-this.lastShot<config.shotInterval*(1-this.effect('fire')))return false;
    this.lastShot=this.elapsed;
    const aimBonus=this.effect('aim');
    const ordered=[...targets].sort((a,b)=>a.dist-b.dist);
    const target=ordered.find(t=>t.dist<=t.radius+aimBonus)??ordered.find(t=>t.insideChart);
    const tracking=.15+this.effect('tracking');
    const speed=config.boltSpeed*(1+this.effect('speed'));
    const damage=1+this.effect('damage')+(this.effect('pierce')?.24:0);
    const add=(extra)=>this.being.push({target,point,tracking,damage:extra?damage*.67:damage,delay:extra?.064:0,travel:clamp((target?.travel||110)/speed,.065,.46),age:0});
    add(false);
    if(target&&this.rng()<this.effect('extra'))add(true);
    this.notify('shot',this.being.at(-1));
    return true;
  }
  impacts(dt) {
    for(const bolt of this.being){
      bolt.age+=dt;
      if(bolt.age>=bolt.travel+bolt.delay&&!bolt.done){
        bolt.done=true;
        const hit=bolt.target?.enemy;
        if(!hit||hit.c.enemy!==hit)continue;
        if(!bolt.target.insideChart){
          const displacement=angular(center([hit.position]),center([bolt.target.aim]));
          if(displacement>bolt.target.leeway+bolt.tracking*18)continue;
        }
        this.hit(hit,bolt.damage);
        for(const next of this.enemies)if(next!==hit&&this.effect('pierce')&&angular(center([next.position]),center([hit.position]))<11)this.hit(next,bolt.damage*this.effect('pierce'));
      }
    }
    for(let i=this.being.length-1;i>=0;i--)if(this.being[i].age>this.being[i].travel+this.being[i].delay+.09)this.being.splice(i,1);
  }
  hit(e,damage) {
    e.hp-=damage;
    e.hit=.13;
    this.notify('hit',e);
    if(e.hp<=0)this.resolve(e,true);
  }
  eventLogic() {
    if(this.event&&this.elapsed>=this.event.until)this.event=null;
    if(this.event?.pending&&this.elapsed>=this.event.pendingAt){
      const c=this.event.pending;
      if(c.state==='clear'&&this.nearFuture(c,19,4)&&this.active.length<config.maxActive)this.warn(c);
      this.event.pending=null;
    }
    if(this.elapsed<(this.eventSchedule[0]??Infinity)||this.event||this.bossRate!==null)return;
    this.eventSchedule.shift();
    const open=this.candidates(24);
    const available=Object.keys(events).filter(id=>!['chain','shower'].includes(id)||(open.length>=2&&this.active.length<=config.maxActive-2));
    const id=available[Math.floor(this.rng()*available.length)];
    this.event={id,until:this.elapsed+events[id].duration,pending:null};
    if(id==='chain'||id==='shower'){
      const first=open[Math.floor(this.rng()*open.length)];
      this.warn(first);
      const others=open.filter(c=>c!==first).sort((a,b)=>angular(a.center,first.center)-angular(b.center,first.center));
      this.event.pending=id==='chain'?others[0]:others.at(-1);
      this.event.pendingAt=this.elapsed+(events[id].delay??1.4);
    }
    this.notify('event',this.event);
  }
  startBoss() {
    const remaining=this.duration-this.elapsed;
    const eligible=this.ordinary.filter(c=>c.visible&&this.nearFuture(c,remaining,config.boss.minHeight)
      &&c.shape.every(p=>p&&Math.hypot(p.x,p.y)<this.aperture*.78));
    if(!eligible.length)return;
    const free=eligible.filter(c=>!activeStates.includes(c.state));
    const source=(free.length?free:eligible).sort((a,b)=>a.vectors.length-b.vectors.length||angular(a.center,vec(this.yaw,this.pitch))-angular(b.center,vec(this.yaw,this.pitch)))[0];
    this.bossRate=this.rate;
    const boss={...source,boss:true,sunken:false,enemy:null,hold:0,kills:0};
    // The boss owns a distinct seal attempt. Cancel a regular wave at this same source.
    if(source.enemy)source.enemy=null;
    if(activeStates.includes(source.state)){source.state='suppressed';source.hold=0;}
    this.links.push(boss);
    this.warn(boss,true);
  }
  finish(result) {
    if(this.result)return;
    this.result=result;
    this.finalRate=this.bossRate??this.rate;
    this.points+=Math.round(this.hp.reduce((a,b)=>a+b,0)*config.scores.hp);
    for(const c of this.links)c.enemy=null;
    this.notify('finish',result);
  }
  step(dt) {
    if(this.result)return;
    this.elapsed=Math.min(this.duration,this.elapsed+dt);
    if(this.elapsed-this.lastSky>=.035){this.updateSky();this.lastSky=this.elapsed;}
    const scaled=this.elapsed/this.duration*config.referenceDuration;
    this.eventLogic();
    if(scaled>=config.boss.at&&this.bossRate===null)this.startBoss();
    if(this.elapsed>=this.nextWarning&&scaled<config.regularEnd&&this.active.length<(scaled<44?1:config.maxActive-1)){
      const choices=this.candidates();
      let c;
      if(this.opening){c=choices.includes(this.opening)?this.opening:undefined;this.opening=null;}
      c??=choices[Math.floor(this.rng()*choices.length)];
      if(c)this.warn(c);
      this.nextWarning=this.elapsed+(scaled<42?config.warningIntervals[0]:config.warningIntervals[1]);
    }
    for(const c of this.links){
      if(activeStates.includes(c.state)&&!c.visible)this.retire(c);
      if(!c.sunken&&(c.state==='warning'||(c.state==='grace'&&!c.boss))&&this.elapsed>=c.until){
        if(this.event?.id!=='silence'||c.boss)this.spawn(c);
      }
      const e=c.enemy;
      if(!e)continue;
      e.t=clamp(e.t+dt*(1-this.effect('slow'))/e.type.flight,0,1);
      e.position=enemyPath(e,e.t);
      e.hit=Math.max(0,e.hit-dt);
      if(e.t>=1)this.resolve(e,false);
      if(this.result)return;
    }
    const regen=this.effect('regen');
    if(regen)this.hp.forEach((_,i)=>this.heal(i,dt*regen));
    this.impacts(dt);
    this.match(dt);
    if(this.elapsed>=this.duration)this.finish(this.bossSealed?'complete':'win');
  }
}
