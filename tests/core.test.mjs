import assert from 'node:assert/strict';
import test from 'node:test';
import {config,seasons} from '../src/config.mjs';
import {compactStarSky,planisphereStarOpacity,starOpacity,starSizeScale,alignment,angular,basis,center,delta,equatorialOfDate,handProjection,horizontal,night,project,sidereal,starLight,sun,transform,vec} from '../src/astronomy.mjs';
import {Game,bossStats,enemyPath,towerPosition,towerStage,towerTarget} from '../src/game.mjs';
import {constellations,stars,starById} from '../src/catalog.mjs';
import {lore,patterns} from '../data/encyclopedia.mjs';
import {blank,load,parseSave,persist,remember} from '../src/save.mjs';
import {chartFrame,handheldStarRadius,inChart} from '../src/renderer.mjs';
const seeded=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const create=(key='winter',fn)=>new Game(key,fn,seeded(58));
function step(g,s,stepSize=.05){for(let t=0;t<s&&!g.result;t+=stepSize)g.step(Math.min(s-t,stepSize));}
function aim(g,c){const {az,alt}=horizontal(c.center);g.setView(az,alt,.60);}
function first(g){step(g,4.1);const c=g.active.find(c=>c.state==='warning');assert.ok(c);return c;}

test('Catalog is complete to magnitude 5 and game figure references are consistent',()=>{
  assert.equal(stars.length,1627);
  assert.equal(new Set(stars.map(s=>s.id)).size,stars.length);
  assert.ok(stars.every(s=>s.mag<=5&&s.iau&&Number.isFinite(s.ra+s.dec)));
  assert.equal(stars.filter(s=>s.exception).length,8);
  for(const [id,c] of Object.entries(constellations)){
    assert.ok(c.core.length>=2&&lore[id]);
    for(const hip of c.ids)assert.ok(starById.get(hip).lines.includes(id));
    for(const hip of lore[id][2])assert.ok(starById.has(hip),id+'/'+hip);
  }
  for(const p of Object.values(patterns))for(const hip of p[2].flat())assert.ok(starById.has(hip));
});
test('Same time on four seasonal dates gives different skies and correct local sunrise direction',()=>{
  const nights=Object.values(seasons).map(s=>night(s.date));
  const sky=nights.map(n=>transform(n.start)([88.7929,7.4071]));
  for(let i=1;i<sky.length;i++)assert.ok(angular(sky[0],sky[i])>70);
  for(const n of nights){
    assert.ok(Math.abs(horizontal(sun(n.end)).alt+.833)<.002);
    assert.ok(n.end-n.start>7*3600000&&n.end-n.start<11*3600000);
  }
  assert.ok(nights[1].sunrise<70&&nights[3].sunrise>111);
});
test('Circumpolar rotation, equator rising and meridian transit use east/north/up coordinates',()=>{
  const n=night(seasons.winter.date), early=transform(n.start), late=transform(n.start+3600000);
  assert.ok(Math.abs(horizontal(early([0,90])).alt-35.45)<1e-8);
  assert.ok(angular(early([0,90]),late([0,90]))<.00001);
  const p=starById.get(11767), pos=equatorialOfDate(p.ra,p.dec,n.start);
  assert.ok(angular(early(pos),late(pos))>.05&&angular(early(pos),late(pos))<.3);
  assert.ok(Math.abs(early([20,0])[1]-late([20,0])[1])>.1);
  const l=sidereal(n.start),meridian=horizontal(early([l,0]));
  const rise=horizontal(early([l+90,0])), set=horizontal(early([l-90,0]));
  assert.ok(Math.abs(delta(meridian.az,180))<1e-6&&Math.abs(meridian.alt-54.55)<1e-6);
  assert.ok(Math.abs(delta(rise.az,90))<1e-6&&Math.abs(rise.alt)<1e-6);
  assert.ok(Math.abs(delta(set.az,270))<1e-6&&Math.abs(set.alt)<1e-6);
  const oneNight=new Game('winter');
  assert.ok(oneNight.sky.positions.some(v=>v[1]<0)&&oneNight.sky.positions.some(v=>v[1]>0));
});
test('Compact displays amplify faint stars and preserve the magnitude ordering',()=>{
  assert.equal(compactStarSky(390,844),true);
  assert.equal(compactStarSky(844,390),true);
  assert.equal(compactStarSky(768,1024),false);
  const faint=starLight(4,0), bright=starLight(1,0);
  const previousMobile75=1-(1-faint.alpha)**(4.2*.75);
  assert.ok(Math.abs(starOpacity(faint.alpha,true)-previousMobile75)<1e-12);
  assert.ok(planisphereStarOpacity*starOpacity(faint.alpha,true)<starOpacity(faint.alpha,true));
  assert.ok(starOpacity(bright.alpha,true)>starOpacity(faint.alpha,true));
  assert.equal(starOpacity(faint.alpha,false),faint.alpha);
  assert.equal(starSizeScale(true),2.8);
  assert.equal(starSizeScale(true,250),7);
  assert.equal(starSizeScale(false,50),.5);
  assert.ok(starOpacity(faint.alpha,true,50)<starOpacity(faint.alpha,true,200));
});
test('Star preferences load with defaults and clamp saved values',()=>{
  const old=JSON.stringify({version:1,kills:12,settings:{volume:.7}});
  assert.equal(blank().settings.starSize,200);
  assert.equal(parseSave(old).settings.starSize,200);
  assert.equal(parseSave(JSON.stringify({version:1,settings:{starSize:100}})).settings.starSize,100);
  assert.equal(parseSave(old).settings.starBrightness,100);
  assert.equal(parseSave(old).kills,12);
  const data=parseSave(JSON.stringify({version:1,settings:{starSize:999,starBrightness:-1}}));
  assert.equal(data.settings.starSize,250);
  assert.equal(data.settings.starBrightness,50);
});
test('Photometry distinguishes hot white-blue, red-orange and yellow-white stars',()=>{
  const m0=starLight(0,0),m5=starLight(5,0);
  assert.ok(Math.abs(m0.f/m5.f-100)<.001);
  const m4=starLight(4,0);
  assert.ok(m0.size/m4.size>2&&m0.alpha/m4.alpha>3);
  assert.ok(m5.size>=1&&m5.alpha>=.18);
  const red=starById.get(27989), blue=starById.get(24436), yellow=starById.get(24608);
  assert.ok(red.rgb[0]>red.rgb[2]&&blue.rgb[2]>blue.rgb[0]&&yellow.rgb[0]>yellow.rgb[2]);
});
test('Ground and sky cardinal directions share a basis with the hand and raised chart',()=>{
  for(const az of [0,90,180,270]){
    const {x,y}=handProjection(vec(az,0),az);
    const left=handProjection(vec(az-90,10),az),right=handProjection(vec(az+90,10),az);
    assert.ok(y<=1e-8&&Number.isFinite(x));
    assert.ok(right.x>left.x);
    const b=basis(az,31),forward=project(vec(az,31),b), p=project(vec(az+8,31),b);
    assert.ok(Math.hypot(forward.x,forward.y)<1e-10&&p.x>0);
    assert.ok(Math.abs(delta(horizontal(towerPosition(az/90)).az,az))<1e-6);
  }
});
test('Alignment requires the right sky position, multiple matches and visibility',()=>{
  const vectors=[vec(174,41),vec(183,36),vec(180,48)],c=center(vectors);
  const t=horizontal(c),shape=vectors.map(v=>project(v,basis(t.az,t.alt)));
  const check=(a,p,s=shape,vs=vectors)=>alignment(vs,s,c,{yaw:a,pitch:p,view:basis(a,p)},.57).ok;
  assert.equal(check(t.az,t.alt),true);
  assert.equal(check(t.az+24,t.alt),false);
  assert.equal(check(t.az,t.alt-16),false);
  assert.equal(check(t.az,t.alt,[shape[2],shape[0],shape[1]]),false);
  assert.equal(check(t.az,t.alt,shape,[...vectors.slice(0,2),vec(183,-6)]),false);
});
test('Warning can be repaired early only after holding an aligned raised chart',()=>{
  const g=create(), c=first(g);
  g.setView(horizontal(c.center).az,0);
  step(g,1.2);assert.equal(c.state,'warning');
  aim(g,c);step(g,1.3);
  assert.equal(c.state,'sealed');assert.equal(g.rate,1);assert.equal(g.early,1);
  assert.equal(g.seals.size,1);assert.equal(g.enemies.length,0);assert.ok(g.points>=config.scores.seal);
});
test('Bolts travel, damage the meteor, and leave time to seek the source',()=>{
  const g=create(), c=first(g);
  step(g,config.warning);const e=c.enemy;
  assert.ok(e&&e.c===c&&e.t>0);
  assert.deepEqual(enemyPath(e,0),e.from);assert.ok(angular(center([enemyPath(e,1)]),center([e.to]))<1e-5);
  aim(g,c);step(g,1.3);assert.equal(c.state,'flying');
  e.hp=1;
  g.fire({x:100,y:100},[{enemy:e,aim:e.position,dist:0,radius:30,leeway:20,travel:110}]);
  assert.equal(e.hp,1);step(g,.28);
  assert.equal(c.state,'grace');assert.equal(g.kills,1);assert.equal(g.seals.size,0);
  assert.ok(c.until-g.elapsed>=config.grace-.4);
  g.setView(horizontal(c.center).az+55,32);step(g,1.3);assert.equal(c.state,'grace');
  aim(g,c);step(g,1.3);assert.equal(c.state,'sealed');
});
test('The handheld chart compresses dots at large display settings and respects its radius',()=>{
  const scale=starSizeScale(true,250), faint=starLight(4,0), bright=starLight(1,0);
  const small=handheldStarRadius(bright.size,scale,75);
  const large=handheldStarRadius(bright.size,scale,115);
  assert.ok(small<large&&large<1.5);
  assert.ok(handheldStarRadius(faint.size,scale,75)<small);
  assert.ok(small<bright.size*.49*scale*.3);
});
test('Aim assist uses the rendered outline in both chart positions',()=>{
  const camera={w:390,h:844,f:270,cx:195,cy:363,aperture:165/270};
  for(const pitch of [-5,7,35]){
    const frame=chartFrame(camera,pitch),edge=frame.r+11;
    assert.ok(inChart({x:frame.x+edge-1,y:frame.y},frame));
    assert.ok(inChart({x:frame.x,y:frame.y+edge*frame.sy-1},frame));
    assert.equal(inChart({x:frame.x,y:frame.y+edge*frame.sy+1},frame),false);
  }
});
test('Off-center shots lock onto a chart target and follow it out of the chart',()=>{
  const g=create(),c=first(g);
  g.spawn(c);
  const enemy=c.enemy,originalHP=enemy.hp,aim=enemy.position;
  const target={enemy,aim,dist:132,radius:24,leeway:11,travel:110,insideChart:false};
  g.fire({x:120,y:260},[target]);g.impacts(.3);
  assert.equal(enemy.hp,originalHP);
  g.elapsed+=config.shotInterval+.01;
  g.fire({x:120,y:260},[{...target,insideChart:true}]);
  enemy.position=vec(15,35).map(x=>x*196);
  g.impacts(.3);
  assert.equal(enemy.hp,originalHP-1);
});
test('In-flight enemy survives source setting; no new wave comes from under horizon',()=>{
  const g=create();
  let found;
  for(let t=4;t<180&&!found;t+=1){
    g.elapsed=t;g.updateSky();
    found=g.ordinary.find(c=>c.visible&&!g.nearFuture(c,5));
  }
  assert.ok(found);
  g.nextWarning=Infinity;g.eventSchedule=[];g.spawn(found);
  const e=found.enemy;
  step(g,5.1);
  assert.equal(found.sunken,true);assert.equal(found.enemy,e);assert.ok(g.missed.has(found.id));
  const hp=g.hp[e.index];step(g,e.type.flight+config.grace+1);
  assert.equal(found.state,'retired');assert.equal(found.enemy,null);assert.ok(g.hp[e.index]<hp);
});
test('Tower stages and boundary-limited attraction restore after repair',()=>{
  assert.deepEqual([100,75,74,50,49,25,24,1,0].map(towerStage),[0,0,1,1,2,2,3,3,4]);
  assert.equal(towerTarget(43,[100,1,100,100]),1);
  assert.equal(towerTarget(31,[100,1,100,100]),0);
  assert.equal(towerTarget(43,[100,100,100,100]),0);
});
test('Blessings apply once per source, recover towers and respect caps and timers',()=>{
  const g=create();
  g.hp=[20,33,45,100];
  g.bless({id:'Tau'},1);g.bless({id:'Tau'},1);
  assert.deepEqual(g.hp,[47,33,45,100]);
  g.bless({id:'Leo'},1);assert.ok(g.effect('damage')>.8);
  g.elapsed+=25;assert.equal(g.effect('damage'),0);
  g.effects.push({key:'ward',value:100,until:Infinity});
  assert.equal(g.effect('ward'),config.limits.ward);
});
test('Events are spaced, gated, and do not overlap boss phase',()=>{
  const emitted=[],g=create('spring',(t,d)=>{if(t==='event')emitted.push([g.elapsed,d.id]);});
  assert.ok(g.eventSchedule.length>=1&&g.eventSchedule.length<=3);
  assert.ok(g.eventSchedule.every((s,i,a)=>i===0||s-a[i-1]>=config.eventGap));
  const scheduled=g.eventSchedule.length;
  g.nextWarning=Infinity;
  for(let i=0;i<2100;i++){
    for(const e of g.enemies)g.resolve(e,true);
    g.step(.1);
  }
  assert.equal(emitted.length,scheduled);
  assert.ok(emitted.length>=1&&emitted.length<=3&&emitted.every(([s])=>s>=48&&s<165));
});
test('Boss scale snapshots seal outcomes and all four seasons have a source near dawn',()=>{
  assert.deepEqual([bossStats(0).hp,bossStats(1).hp,bossStats(.5).dmg],[45,15,53]);
  for(const key of Object.keys(seasons)){
    const g=create(key);
    const a=g.ordinary[0],b=g.ordinary[1];
    a.exposed=true;a.state='sealed';b.exposed=true;b.state='retired';
    g.elapsed=config.boss.at;g.updateSky();
    g.startBoss();
    assert.equal(g.bossRate,.5,key);
    b.state='sealed';assert.equal(g.bossRate,.5);
    assert.ok(g.links.at(-1).boss);
    const boss=g.links.at(-1);g.spawn(boss);
    assert.equal(boss.enemy.hp,30);
    g.resolve(boss.enemy,true);
    assert.equal(g.bossDefeated,true);
    g.seal(boss);g.elapsed=g.duration-.02;g.step(.03);
    assert.equal(g.result,'complete');
  }
});
test('Unattended towers fall before midnight in all seasons on representative waves',()=>{
  for(const [season,seed] of [['spring',112],['summer',58],['autumn',201],['winter',7927],['winter',126]]){
    const g=new Game(season,()=>{},seeded(seed));
    const cutoff=Date.parse(seasons[season].date+'T00:00:00+09:00')+86400000;
    while(!g.result&&g.ms<cutoff)g.step(.22);
    assert.equal(g.result,'loss',season+' '+seed);
    assert.ok(g.ms<cutoff);
  }
});
test('A successful interception leaves a longer seal window than a tower impact',()=>{
  const g=create(),c=first(g);
  g.spawn(c);g.resolve(c.enemy,false);
  assert.equal(c.until,g.elapsed+7);
  g.spawn(c);g.resolve(c.enemy,true);
  assert.equal(c.until,g.elapsed+11.5);
});
test('An unsealed boss wave removes 80 HP from the impacted tower, subject to wards',()=>{
  const notices=[];
  const g=create('winter',(type,data)=>{if(type==='damage')notices.push(data);});
  g.resolve({c:{boss:true},index:2,type:bossStats(0)},false);
  assert.deepEqual(g.hp,[100,100,20,100]);
  assert.deepEqual(notices[0],{index:2,hp:20,amount:80,boss:true});
  g.effects.push({key:'ward',value:.17,until:Infinity});
  g.resolve({c:{boss:true},index:3,type:bossStats(0)},false);
  assert.equal(g.hp[3],34);
  assert.equal(bossStats(1).dmg,25);
});
test('Dawn victory, damage defeat, and repeated kills do not farm score',()=>{
  const win=create();win.elapsed=win.duration-.01;win.step(.03);assert.equal(win.result,'win');assert.equal(win.points,800);
  const g=create(),c=first(g);g.spawn(c);g.resolve(c.enemy,true);
  const given=g.points;g.spawn(c);g.resolve(c.enemy,true);assert.equal(g.points,given);
  g.spawn(c);g.hp[c.enemy.index]=1;g.resolve(c.enemy,false);assert.equal(g.result,'loss');
});
test('Versioned encyclopedia saves one entry, cumulative seals and per-season records',()=>{
  const save=blank(),now=new Date('2025-01-01T16:00:00Z');
  assert.equal(remember(save,'Ori',now),true);
  assert.equal(remember(save,'Ori',new Date('2026-02-22')),false);
  save.high.winter=620;save.collection.winter=.16;save.kills=12;save.bossSeals=1;
  const file=new Map(),storage={getItem:key=>file.get(key),setItem:(key,val)=>file.set(key,val)};
  assert.equal(persist(storage,save),true);assert.deepEqual(load(storage),save);
  assert.deepEqual(load(storage).stars,{Ori:{date:'2025-01-02',count:2}});
  assert.deepEqual(parseSave('{"version":423}'),blank());
  assert.deepEqual(parseSave('invalid'),blank());
});
