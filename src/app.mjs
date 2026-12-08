import {NakamaSession} from '../integration/nakama-adapter.mjs';
import {linkPanel} from '../integration/nakama-ui.mjs';
import {config,seasons,blessings,events,location} from './config.mjs';
import {Game,directions,hudDirection,towerStage} from './game.mjs';
import {compactStarSky,starLight,starOpacity,starSizeScale,clamp,wrap,delta,horizontal,night,transform,equatorialOfDate} from './astronomy.mjs';
import {constellations,starById} from './catalog.mjs';
import {Renderer} from './renderer.mjs';
import {Audio} from './audio.mjs';
import {load,persist,remember,seasonKeys,starControls} from './save.mjs';
import {groups,lore,patterns} from '../data/encyclopedia.mjs';
import {emblems} from '../data/emblems.mjs';

const $=id=>document.getElementById(id);
const screen=$('screen'), view=$('view'), audio=new Audio();
const renderer=new Renderer($('world'),view);
let storage;
try{storage=window.localStorage;}catch{}
const save=load(storage);
audio.set(!save.settings.mute,save.settings.volume);
const html=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const digits=n=>Math.floor(n).toLocaleString('ja-JP');
const JST=ms=>new Date(ms+32400000);
const time=ms=>JST(ms).toISOString().slice(11,16);
const date=ms=>JST(ms).toISOString().slice(5,10).replace('-','/');
let mode='menu',g=new Game('winter'),last=0,lastHUD=-Infinity,announcement='',announcementUntil=0;
let newEntries=[],newHigh=false,installPrompt,storageFailed=false,settingsFrom='menu',pausedFromHidden=false;
let activePointer=null,sensor=null,lastTilt=0;
const held=new Map();
const debug=new URLSearchParams(window.location.search).has('debug');
const angles={left:[-1,0],right:[1,0],up:[0,1],down:[0,-1]};
const mapping={ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right',ArrowUp:'up',w:'up',ArrowDown:'down',s:'down'};
const defaultStatus='早見盤で異常な光を探そう';
const towers=Array.from({length:4},(_,i)=>{
  const el=document.createElement('div');el.className='tower';
  el.innerHTML='<span>'+directions[i]+' <b>100</b></span><div class="track"><i></i></div>';
  $('towers').append(el);return el;
});
function persistNow(){storageFailed=!persist(storage,save);}
function updateCollections() {
  for(const key of seasonKeys){
    const ids=Object.keys(lore).filter(id=>lore[id][0]===key);
    save.collection[key]=ids.filter(id=>save.stars[id]).length/ids.length;
  }
}
updateCollections();
function tell(s,duration=3){announcement=s;announcementUntil=g.elapsed+duration;if(mode==='play')$('notice').textContent=s;}
const link=new NakamaSession();
let linkedRun=false, activeAt=null, playedMs=0, pendingSeason;
function stopClock(){if(activeAt!==null){playedMs+=performance.now()-activeAt;activeAt=null;}}
async function report(){const task=link.report();show('result');await task;if(mode==='result'&&linkedRun)show('result');}
function notify(type,detail) {
  renderer.feedback(type,detail,g);
  if(type==='finish'){
    const best=save.high[g.season]||0;
    if(g.points>best){save.high[g.season]=g.points;newHigh=true;}
    persistNow();audio.cue(detail);stopClock();
    if(linkedRun){link.capture(g,playedMs/1000);void report();}else show('result');
    return;
  }
  audio.cue(type);
  switch(type){
    case 'warning':tell('早見盤に異常な光',2.4);break;
    case 'spawn':tell('魔物が結界塔へ接近',2.1);break;
    case 'damage':tell(directions[detail.index]+'の結界塔 '+(detail.boss?'大魔物が直撃':'被弾')+'　耐久 −'+detail.amount,2.6);break;
    case 'sunken':tell(detail.name+'の主要な星が地平線へ沈んだ',2.4);break;
    case 'bossWarning':tell('大魔物の予兆　早見盤を確認',4);break;
    case 'bossSpawn':tell('大魔物襲来',4);break;
    case 'event':tell(events[detail.id].name,4);break;
    case 'kill':
      save.kills++;persistNow();
      tell(detail.c.name+'の方角へ早見盤を掲げよう',2.9);
      break;
    case 'seal': {
      if(remember(save,detail.c.id))newEntries.push(detail.c.id);
      if(detail.c.boss)save.bossSeals++;
      updateCollections();persistNow();
      if(detail.blessing)audio.cue('blessing');
      tell((detail.c.boss?'大魔物 完全封印':detail.c.name+' 封印成功')+'　+'+detail.score
        +(detail.blessing?'　'+detail.blessing[0]+'の加護・'+detail.blessing[1]:''),3.65);
      break;
    }
  }
}
function start(key,linked=false) {
  linkedRun=linked;playedMs=0;activeAt=null;
  audio.unlock();g=new Game(key,notify,Math.random,debug?config.duration:undefined);
  sensor=null;newEntries=[];newHigh=false;pausedFromHidden=false;renderer.seals=[];renderer.recoil=0;renderer.damage=0;
  for(const p of renderer.particles)p.life=0;
  announcement='この方角の結界塔を確認しよう';announcementUntil=3.5;
  show('play');
}
const action=(name,label,primary=false)=>'<button type="button" '+(primary?'class="primary" ':'')+'data-action="'+name+'">'+label+'</button>';
const card=(id,c,onclick=true)=>'<'+(onclick?'button type="button" data-entry="'+id+'"':'div')+' class="card">'+diagram(c.paths)+'<b>'+html(c.name)+'</b></'+(onclick?'button':'div')+'>';
function diagram(paths, large=false) {
  const entries=[...new Set(paths.flat())].map(id=>starById.get(id)).filter(Boolean);
  if(!entries.length)return '';
  const reference=entries[0].ra;
  const coordinates=entries.map(s=>[delta(s.ra,reference)*Math.cos(s.dec*Math.PI/180),s.dec]);
  const x=coordinates.map(p=>p[0]),y=coordinates.map(p=>p[1]);
  const minX=Math.min(...x),maxX=Math.max(...x),minY=Math.min(...y),maxY=Math.max(...y);
  const zoom=Math.min(112/Math.max(1,maxX-minX),58/Math.max(1,maxY-minY));
  const p=(i)=>[(70-(x[i]-(minX+maxX)/2)*zoom).toFixed(1),(39-(y[i]-(minY+maxY)/2)*zoom).toFixed(1)];
  const index=new Map(entries.map((s,i)=>[s.id,i]));
  return '<svg '+(large?'class="figure" ':'')+'viewBox="0 0 140 78" role="img" aria-label="星座線">' +
    paths.map(path=>'<polyline fill="none" stroke="#7ea8cb" stroke-width=".74" points="'+path.filter(id=>index.has(id)).map(id=>p(index.get(id)).join(',')).join(' ')+'"/>').join('')+
    entries.map((s,i)=>{const [x,y]=p(i);return '<circle cx="'+x+'" cy="'+y+'" r="'+Math.min(3.25,s.size*.77)+'" fill="'+color(s)+'" opacity="'+Math.max(.35,s.alpha)+'"/>';}).join('')+'</svg>';
}
function color(s){return 'rgb('+s.rgb.map(v=>Math.round(v*255)).join(',')+')';}
function colorName(s){
  if(s.bv===null)return '色のデータなし';
  if(s.bv<.25)return '青白色';
  if(s.bv<.58)return '白色';
  if(s.bv<1.08)return '黄白色';
  return s.bv<1.64?'橙色':'赤橙色';
}
function engraving() {
  const points=[[75,86],[135,61],[173,106],[238,143],[220,218],[156,234],[108,183],[116,130]];
  return '<svg viewBox="0 0 320 320" fill="none" aria-hidden="true"><g stroke="currentColor">'+[117,123,138,149].map(r=>'<circle cx="160" cy="160" r="'+r+'"/>').join('')+
    Array.from({length:96},(_,i)=>'<path transform="rotate('+i*3.75+' 160 160)" d="M160 14v'+(i%4===0?8:3)+'"/>').join('')+
    '<path stroke-dasharray="2 5" d="M40 160h240M160 38v244"/><polyline points="'+points.join(' ')+'"/></g>'+
    points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(i%3===0?3:1.7)+'" fill="#e9ca8c"/>').join('')+'</svg>';
}
function menu() {
  return '<div class="title-shell"><div class="hero"><div class="brand"><img src="./assets/icon-192.png" alt=""><span>星座結界防衛アクション</span></div>'+
    '<h1 id="screen-title">星封の守護者</h1><p>夜空に早見盤を掲げ、星座の結界をつなぎ直せ。<br>東西南北の四つの塔を守り、夜明けを迎えよう。</p>'+
    (link.ready?'<p>なかまひろば連携プレイ · オンライン通信が必要です</p>':link.problem?'<p role="status">'+(link.status==='start-expired'?'連携の有効期限が切れました。':'連携を開始できません。')+'なかまひろばから開き直してください。</p>':'')+
    (link.available?action('bbs-return','なかまひろばへ戻る')+action('bbs-local','報酬対象外で通常プレイ'):'')+
    '<div class="chapter">季節を選ぶ</div><div class="seasons">'+Object.entries(seasons).map(([k,s],i)=>
      '<button '+(link.problem?'disabled ':'')+'class="season" data-season="'+k+'" style="--tint:'+['#f5aaaf','#8ad8eb','#e6b77b','#b1c3fb'][i]+'"><span class="emblem" aria-hidden="true">'+s.mark+'</span><b>'+s.name+'の夜</b><small>'+s.sky+'</small></button>').join('')+
    '</div><nav class="links">'+action('book','星座図鑑')+action('help','遊び方')+action('settings','設定')+(installPrompt?action('install','インストール'):'')+'</nav>'+
    '<div class="about">'+location.name+'の実際の星空　｜　一晩 約'+Math.round(config.duration/60*10)/10+'分</div></div><div class="title-engraving">'+engraving()+'</div></div>';
}
const shell=(title,content,nav='')=>'<article class="dialog"><h1 id="screen-title" tabindex="-1">'+title+'</h1>'+content+'<nav class="links">'+nav+'</nav></article>';
function updateStarPreview(){
  const preview=$('star-preview');
  if(!preview)return;
  const compact=compactStarSky(view.clientWidth,view.clientHeight);
  const scale=starSizeScale(compact,save.settings.starSize);
  for(const dot of preview.querySelectorAll('[data-magnitude]')){
    const star=starLight(Number(dot.dataset.magnitude),.25);
    dot.style.width=dot.style.height=(star.size*scale*1.1)+'px';
    dot.style.opacity=starOpacity(star.alpha,compact,save.settings.starBrightness);
  }
}
function settings() {
  return shell('設定','<label>音量 <input id="volume" type="range" min="0" max="100" value="'+Math.round(save.settings.volume*100)+'"><output id="volume-val">'+Math.round(save.settings.volume*100)+'%</output></label>'+
    '<label><input id="mute" type="checkbox" '+(save.settings.mute?'checked':'')+'>ミュート</label>'+
    '<label>描画品質 <select id="quality"><option value="high">標準</option><option value="low" '+(save.settings.quality==='low'?'selected':'')+'>軽量</option></select></label>'+
    '<fieldset class="star-settings"><legend>星の表示</legend>'+starControls.map(({key,label,min,max})=>
      '<label>'+label+' <input id="'+key+'" type="range" min="'+min+'" max="'+max+'" step="5" value="'+save.settings[key]+'"><output id="'+key+'-val" for="'+key+'">'+save.settings[key]+'%</output></label>').join('')+
    '<div id="star-preview" class="star-preview" aria-label="星の見え方プレビュー">'+[1,2,4].map(m=>'<span><i data-magnitude="'+m+'" aria-hidden="true"></i>'+m+'等星</span>').join('')+'</div></fieldset>'+
    (debug&&!link.available?'<h2>バランス確認</h2><label>1晩の秒数 <input id="debug-duration" type="number" min="35" max="600" value="'+config.duration+'"></label><label>封印維持秒数 <input id="debug-hold" type="number" step=".1" min=".2" max="4" value="'+config.alignment.hold+'"></label>':''),
    action('settingsBack','戻る'));
}
function help() {
  return shell('遊び方','<p>夜になると古い星座結界が弱まり、魔物が流星となって村を襲う。魔法使いのあなたは、左手の早見盤と右手の杖で村の四つの塔を守ります。</p><ol><li>左右ボタンで村を見回す。短く押すと少しだけ、長押しすると連続で回る。塔の「北・東・南・西」が目印。</li>'+
    '<li>早見盤の黄色い光は破損の予兆。赤は魔物が飛んでいる印。魔物を早見盤の枠に入れて発射すると、魔法弾が自動で追尾する。迎撃すると星座が金色になり、封印できる。</li>'+
    '<li>端末を上に傾けるか、▲で盤を掲げる。早見盤の星と空にある星を重ね、そのまま保つ。封印が進むと盤の内側に金色の輪が伸びる。</li>'+
    '<li>4本の塔を夜明けまで守ると勝利。大魔物の撃退後に襲来元も封印すれば完全勝利。</li></ol>'+
    '<p>PCは矢印キーまたは WASD で上下左右、クリックまたは Space で発射、Esc で一時停止。画面をドラッグしても視点を動かせる。</p>'+
    '<p>手元の早見盤では、向いている方角が上。空に掲げた盤は、見上げた視線に合わせて表示する。恒星は夜の間に東から西へ動く。南の空を通る星は南中の頃に最も高く、北極星近くの星は北天の極を中心に回る。</p>'+
    '<h2>夜に起こること</h2><dl>'+Object.values(events).map(e=>'<dt>'+e.name+'</dt><dd>'+e.desc+'</dd>').join('')+'</dl>',
    action('menu','季節選択へ'));
}
function book() {
  const known=Object.keys(constellations).filter(id=>save.stars[id]).length;
  const sections=Object.entries(groups).map(([key,name])=>{
    const ids=Object.keys(lore).filter(id=>lore[id][0]===key);
    const contents=key==='patterns'?Object.entries(patterns).map(([id,p])=>[p[1].every(k=>save.stars[k]),id,{name:p[0],paths:p[2]}]):
      ids.map(id=>[Boolean(save.stars[id]),id,constellations[id]]);
    const groupCount=contents.filter(([open])=>open).length;
    return '<details class="group" '+(key==='winter'||key==='north'?'open':'')+'><summary>'+name+'　'+groupCount+' / '+contents.length+'</summary><div class="cards">'+
      contents.map(([open,id,c])=>open?card(id,c):'<div class="card locked"><b>'+html(c.name)+'</b><small>未登録'+(seasons[key]?'・'+seasons[key].name:'')+'</small></div>').join('')+'</div></details>';
  }).join('');
  return shell('星座図鑑','<p>登録 '+known+' / '+Object.keys(constellations).length+'　｜　総撃退 '+digits(save.kills)+'　｜　大魔物封印 '+digits(save.bossSeals)+'</p>'+
    '<p>'+seasonKeys.map(k=>seasons[k].name+' '+Math.round(save.collection[k]*100)+'%').join('　・　')+'</p>'+sections,action('menu','季節選択へ'));
}
function viewingTime(id,group) {
  const st=seasons[group]||seasons.winter;
  const n=night(st.date), ids=constellations[id].core;
  if(group==='north')return '北の空。季節や時刻によって北極星を取り巻く向きが変わる。';
  let best;
  for(let i=0;i<=16;i++){
    const ms=n.start+i*.5*3600000;if(ms>n.end)break;
    const it=transform(ms), points=ids.map(id=>{const s=starById.get(id);return it(equatorialOfDate(s.ra,s.dec,ms));});
    if(points.some(v=>v[1]<=0))continue;
    const avg=horizontal(points.reduce((a,v)=>a.map((n,i)=>n+v[i]),[0,0,0]));
    if(!best||avg.alt>best.alt)best={...avg,ms};
  }
  if(!best)return '地平線が開けた場所から、早見盤で観察時刻を調べよう。';
  const clock=JST(best.ms).getUTCHours();
  return (seasons[group]?.name||'冬')+'の代表日、'+(clock<6?'翌':'')+time(best.ms)+'ごろの'+hudDirection(best.az)+'の空（横浜付近）。';
}
function entry(id) {
  const p=patterns[id];
  if(p&&p[1].every(k=>save.stars[k]))return shell(p[0],diagram(p[2],true)+'<p>'+p[3]+'</p><p>星の並び（アステリズム）　'+p[1].map(k=>constellations[k].name).join('・')+'</p>',action('book','図鑑へ戻る'));
  const c=constellations[id], l=lore[id], record=save.stars[id];
  if(!c||!l||!record)return book();
  const [group,,ids,guide,related,myth]=l, b=blessings[id];
  return shell(c.name,'<div class="star-detail"><svg class="crest" viewBox="0 0 64 64" role="img" aria-label="星座の紋章"><path d="'+emblems[id]+'"/></svg>'+diagram(c.paths,true)+'</div>'+
    '<h2>空での見つけ方</h2><p>'+viewingTime(id,group)+' '+guide+'</p><p>関連する星座　'+related.map(k=>constellations[k].name).join('・')+'</p>'+
    '<h2>主な恒星</h2><div class="star-list">'+ids.map(id=>starById.get(id)).filter(Boolean).map(s=>'<span><i style="background:'+color(s)+'"></i>'+html(s.name)+' '+s.mag.toFixed(2)+'等・'+colorName(s)+'</span>').join('')+'</div>'+
    '<h2>星座の物語</h2><p>'+myth+'</p><h2>ゲームの加護</h2><p>'+b[0]+'の加護　'+b[1]+'</p><p>初回封印 '+html(record.date)+'　・　累計 '+record.count+'回</p>',action('book','図鑑へ戻る'));
}
function result() {
  const outcome={win:'夜明け・防衛成功',complete:'完全勝利',loss:'結界崩壊'}[g.result];
  const boss=g.bossSealed?'完全封印':g.bossDefeated?'撃退・未封印':g.bossRate!==null?'未撃退':'未出現';
  const buffs=[...g.acquired.values()].map(b=>b[0]+'の加護').join('、');
  const rows=[['得点',digits(g.points)+(newHigh?'　自己記録更新':'')],['魔物撃退',g.kills+' 体'],['星座封印',g.seals.size+' 件（破損前 '+g.early+'）'],['封印成功率',Math.round(g.finalRate*100)+'%'],['未封印で沈んだ星座',g.missed.size+' 件'],['大魔物',boss],
    ['塔の残存耐久値',g.hp.map((h,i)=>directions[i]+' '+Math.ceil(h)).join('　')],['得た加護',buffs||'なし'],['新たに登録',newEntries.map(id=>constellations[id].name).join('、')||'なし']];
  return shell(outcome,'<p>'+seasons[g.season].name+'の夜　・　自己記録 '+digits(save.high[g.season]||0)+'</p>'+
    (storageFailed?'<p role="status">このブラウザでは戦績を端末に保存できません。</p>':'')+
    '<dl>'+rows.map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')+'</dl>'+
    (g.seals.size?'<h2>今回封印した星座</h2><div class="cards">'+[...g.seals].map(id=>card(id,constellations[id],false)).join('')+'</div>':''),
    linkedRun?action('bbs-return','なかまひろばへ戻る')+action('bbs-retry-local','通常プレイでもう一度（報酬対象外）'):action('retry','同じ季節でもう一度',true)+action('menu','季節選択へ')+action('book','星座図鑑'));
}
function show(next,arg) {
  if(mode==='play'&&next!=='play')stopClock();
  if(next==='play'&&activeAt===null&&!document.hidden)activeAt=performance.now();
  mode=next;
  held.clear();activePointer=null;
  const playing=mode==='play';
  $('hud').hidden=!playing;$('controls').hidden=!playing;screen.hidden=playing;
  if(playing){view.focus({preventScroll:true});lastHUD=-Infinity;return;}
  screen.className=mode==='menu'?'title':'';
  if(mode==='menu')screen.innerHTML=menu();
  else if(mode==='pause')screen.innerHTML=shell('一時停止',pausedFromHidden?'<p>別の画面に移動したため、防衛を一時停止しました。</p>':'',
    action('resume','防衛を再開',true)+action('settings','設定')+action('menu',linkedRun?'離脱して季節選択へ（送信なし）':'季節選択へ')+(linkedRun?action('bbs-return','離脱してなかまひろばへ戻る'):''));
  else if(mode==='help')screen.innerHTML=help();
  else if(mode==='book')screen.innerHTML=book();
  else if(mode==='entry')screen.innerHTML=entry(arg);
  else if(mode==='settings'){screen.innerHTML=settings();updateStarPreview();}
  else if(mode==='result'){screen.innerHTML=result();if(linkedRun)screen.querySelector('nav').before(linkPanel(link));}
  else if(mode==='bbs-prepare')screen.innerHTML=shell('連携プレイの準備','<p>'+seasons[pendingSeason].name+'の夜。矢印ボタンで操作できます。傾き操作はプレイ画面で有効にできます。</p>',action('bbs-start','防衛を開始',true)+action('menu','季節選択へ')+action('bbs-return','なかまひろばへ戻る'));
  else if(mode==='bbs-starting')screen.innerHTML=shell('開始を報告中','<p role="status">なかまひろばに接続しています。</p>');
  screen.scrollTop=0;
  if(mode!=='menu')$('screen-title')?.focus({preventScroll:true});
}
screen.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  const {action:name,season,entry}=b.dataset;
  if(season){if(link.ready){pendingSeason=season;show('bbs-prepare');}else if(!link.problem)start(season);return;}
  if(name==='bbs-start'&&mode==='bbs-prepare'&&link.ready){audio.unlock();show('bbs-starting');if(await link.begin()){start(pendingSeason,true);if(document.hidden){pausedFromHidden=true;show('pause');}}else show('menu');return;}
  if(name==='bbs-return'){const url=link.returnUrl;if(url)window.location.assign(url);return;}
  if(name==='bbs-local'||name==='bbs-retry-local'){const key=g.season;link.abandon();linkedRun=false;if(name==='bbs-retry-local')start(key);else show('menu');return;}
  if(name==='bbs-resend'&&linkedRun&&link.retryable){void report();return;}
  if(entry){show('entry',entry);return;}
  if(name==='install'&&installPrompt){
    const prompt=installPrompt;installPrompt=null;await prompt.prompt();show('menu');return;
  }
  if(name==='retry'){start(g.season);return;}
  if(name==='resume'){pausedFromHidden=false;show('play');return;}
  if(name==='settings'){settingsFrom=mode;show('settings');return;}
  if(name==='settingsBack'){show(settingsFrom);return;}
  if(name==='menu'){if(linkedRun){link.abandon();linkedRun=false;}g=new Game('winter');g.yaw=6;show('menu');return;}
  if(name)show(name);
});
screen.addEventListener('input',e=>{
  const {id,value,checked}=e.target;
  if(id==='volume'){save.settings.volume=Number(value)/100;$('volume-val').textContent=value+'%';}
  else if(id==='mute')save.settings.mute=checked;
  else if(id==='quality')save.settings.quality=value;
  else if(starControls.some(control=>control.key===id)){
    save.settings[id]=Number(value);
    $(id+'-val').textContent=value+'%';
    updateStarPreview();persistNow();return;
  }
  else if(debug&&id==='debug-duration'&&+value>=35&&+value<=600){config.duration=+value;return;}
  else if(debug&&id==='debug-hold'&&+value>=.2&&+value<=4){config.alignment.hold=+value;return;}
  else return;
  audio.set(!save.settings.mute,save.settings.volume);persistNow();
});
function move(dx,dy) {
  if(dy&&sensor?.base!=null)sensor.offset+=dy;
  g.setView(g.yaw+dx,g.pitch+dy);
}
function begin(key,source) {
  if(mode!=='play'||held.has(source))return;
  held.set(source,{key,start:performance.now()});
  move(...angles[key].map(x=>x*config.tapAngle));
}
for(const b of document.querySelectorAll('[data-key]')){
  b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);begin(b.dataset.key,e.pointerId);});
  for(const end of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(end,e=>held.delete(e.pointerId));
  b.addEventListener('click',e=>{if(e.detail===0&&mode==='play')move(...angles[b.dataset.key].map(x=>x*config.tapAngle));});
}
function shoot(x,y){if(mode==='play')g.fire({x,y},renderer.targets(g,x,y));}
view.addEventListener('pointerdown',e=>{
  if(mode!=='play'||e.button>0||activePointer)return;
  view.setPointerCapture(e.pointerId);
  activePointer={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,drag:false};
});
view.addEventListener('pointermove',e=>{
  const p=activePointer;if(!p||p.id!==e.pointerId)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  if(p.drag)move(-dx*.27,dy*.24);
  else if((p.dx+=Math.abs(dx))+(p.dy+=Math.abs(dy))>7)p.drag=true;
  p.x=e.clientX;p.y=e.clientY;
});
view.addEventListener('pointerup',e=>{
  if(activePointer?.id!==e.pointerId)return;
  if(!activePointer.drag){const r=view.getBoundingClientRect();shoot(e.clientX-r.left,e.clientY-r.top);}
  activePointer=null;
});
view.addEventListener('pointercancel',()=>activePointer=null);
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&(mode==='play'||mode==='pause')){
    e.preventDefault();if(!e.repeat)show(mode==='play'?'pause':'play');return;
  }
  if(mode!=='play')return;
  const key=mapping[e.key];
  if(key){e.preventDefault();begin(key,e.code);}
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();shoot(renderer.w*.5,renderer.h*.43);}
},true);
window.addEventListener('keyup',e=>held.delete(e.code));
window.addEventListener('blur',()=>{held.clear();activePointer=null;});
$('pause').onclick=()=>{if(mode==='play')show('pause');};
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&mode==='play'){pausedFromHidden=true;show('pause');}
  last=0;
});
window.addEventListener('pagehide',()=>{if(mode==='play'){pausedFromHidden=true;show('pause');}});
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();installPrompt=e;if(mode==='menu')show('menu');
});
window.addEventListener('appinstalled',()=>{installPrompt=null;if(mode==='menu')show('menu');});
$('tilt').onclick=async()=>{
  if(sensor){sensor=null;tell('傾き操作を解除');return;}
  try{
    const api=window.DeviceOrientationEvent;
    if(!api)throw Error();
    if(typeof api.requestPermission==='function'&&await api.requestPermission()!=='granted')throw Error();
    if(mode!=='play')return;
    const state={base:null,offset:g.pitch,beta:null};
    sensor=state;tell('端末を楽な角度で構えて傾けよう');
    setTimeout(()=>{if(sensor===state&&state.base===null){sensor=null;tell('傾きを取得できません。▲▼かドラッグで操作できます。',4);}},1900);
  }catch{tell('傾きは使えません。▲▼かドラッグで操作できます。',4);}
};
function orientationAngle(){return window.screen.orientation?.angle??window.orientation??0;}
window.addEventListener('deviceorientation',e=>{
  if(!sensor||mode!=='play'||e.beta==null)return;
  const a=orientationAngle();
  const v=a===90?-(e.gamma??0):a===270||a===-90?(e.gamma??0):a===180?-e.beta:e.beta;
  if(sensor.base===null){sensor.base=v;sensor.offset=g.pitch;}
  sensor.beta=v;lastTilt=performance.now();
});
window.addEventListener('resize',()=>{
  updateStarPreview();
  if(sensor&&sensor.angle!==orientationAngle()){sensor.base=null;sensor.beta=null;sensor.angle=orientationAngle();}
});
function updateInput(dt,c) {
  let dx=0,dy=0;
  const now=performance.now();
  const keys=new Set([...held.values()].filter(k=>now-k.start>=205).map(k=>k.key));
  for(const k of keys){dx+=angles[k][0];dy+=angles[k][1];}
  move(dx*dt*config.yawSpeed,dy*dt*config.pitchSpeed);
  if(sensor?.beta!=null&&now-lastTilt<=1400&&!dy){
    const relative=delta(sensor.beta,sensor.base);
    const d=Math.sign(relative)*Math.max(0,Math.abs(relative)-config.tiltDeadZone);
    const target=clamp(sensor.offset+config.tiltSensitivity*d,...config.pitchBounds);
    g.pitch+=(target-g.pitch)*(1-Math.exp(-dt*config.tiltResponse));
  }
  g.aperture=c.aperture-.035;
}
function hud() {
  $('clock').textContent=time(g.ms);
  $('game-date').textContent=seasons[g.season].name+' '+date(g.ms);
  $('score').textContent=digits(g.points);
  $('direction').textContent=hudDirection(g.yaw)+' '+Math.round(wrap(g.yaw))%360+'°　高度 '+Math.round(g.pitch)+'°';
  $('tilt').textContent=sensor?'傾き ON':'傾き操作';$('tilt').setAttribute('aria-pressed',String(Boolean(sensor)));
  $('notice').textContent=g.elapsed<announcementUntil?announcement:'';
  const add=g.effects.find(e=>Number.isFinite(e.until)&&e.until>g.elapsed);
  $('timed').textContent=add?add.title+'の加護　'+Math.ceil(add.until-g.elapsed)+'秒':'';
  towers.forEach((el,i)=>{
    const h=g.hp[i],stage=towerStage(h);
    el.querySelector('b').textContent=Math.ceil(h);
    const bar=el.querySelector('i');bar.style.width=h+'%';bar.style.background=['#8bd4e7','#95b9ef','#e9ad7c','#fa8072','#637180'][stage];
    el.setAttribute('aria-label',directions[i]+'の塔 '+Math.ceil(h)+'、'+['正常','弱体化','損傷','崩壊寸前','崩壊'][stage]);
  });
  const follow=g.selected;
  $('status').textContent=g.lock>0?'そのまま星を重ねて封印':
    follow?.state==='grace'?(follow.boss?'大魔物の星座を封印':'星を重ねて封印　'+Math.max(0,follow.until-g.elapsed).toFixed(1)+'秒'):
      g.enemies.length?'早見盤の枠に魔物を入れてタップ':
        g.active.length?'光った星の形を、夜空に重ねよう':defaultStatus;
}
let lastPaintMode, lastPaintAt=-Infinity;
function frame(now) {
  const dt=last?Math.min(.06,(now-last)/1000):0;
  last=now;
  if(!document.hidden){
    const c=renderer.bounds(save.settings.quality);
    if(mode==='play'){
      updateInput(dt,c);g.step(dt);if(mode==='play')audio.ambience(g);
      if(now-lastHUD>93){hud();lastHUD=now;}
    }
    if(c.w&&c.h&&(mode==='play'||mode!==lastPaintMode||now-lastPaintAt>95)){
      renderer.render(g,c,mode==='play'?dt:0,mode==='menu'||mode==='help'||mode==='book'||mode==='entry',save.settings);
      lastPaintMode=mode;lastPaintAt=now;
    }
  }
  requestAnimationFrame(frame);
}
show('menu');g.yaw=6;
if(debug&&!link.available)window.starward={get game(){return g;},renderer,start,show,save};
requestAnimationFrame(frame);
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(error=>console.warn('Offline cache:',error));
