export const saveKey='starward.progress';
export const seasonKeys=['spring','summer','autumn','winter'];
export const starControls=[
  {key:'starSize',label:'星の大きさ',min:50,max:250},
  {key:'starBrightness',label:'星の明るさ',min:50,max:200}
];
export const blank=()=>({version:1,stars:{},kills:0,bossSeals:0,high:{},collection:{},settings:{mute:false,volume:.55,quality:'high',starSize:200,starBrightness:100}});
export function parseSave(raw) {
  try{
    const old=JSON.parse(raw);
    if(!old||old.version!==1)return blank();
    const clean=blank();
    for(const k of ['kills','bossSeals'])if(Number.isInteger(old[k])&&old[k]>=0)clean[k]=old[k];
    for(const season of seasonKeys){
      if(Number.isFinite(old.high?.[season]))clean.high[season]=Math.max(0,old.high[season]);
      if(Number.isFinite(old.collection?.[season]))clean.collection[season]=Math.max(0,Math.min(1,old.collection[season]));
    }
    for(const [id,s] of Object.entries(old.stars||{})){
      if(!/^[A-Z][A-Za-z]{2}$/.test(id)||typeof s?.date!=='string'||!Number.isInteger(s.count)||s.count<1)continue;
      clean.stars[id]={date:s.date,count:s.count};
    }
    if(Number.isFinite(old.settings?.volume))clean.settings.volume=Math.min(1,Math.max(0,old.settings.volume));
    for(const {key,min,max} of starControls){
      const value=old.settings?.[key];
      if(Number.isFinite(value))clean.settings[key]=Math.min(max,Math.max(min,Math.round(value)));
    }
    clean.settings.mute=old.settings?.mute===true;
    clean.settings.quality=old.settings?.quality==='low'?'low':'high';
    return clean;
  }catch{return blank();}
}
export function remember(save,id,now=new Date()){
  const existing=save.stars[id];
  if(existing){existing.count++;return false;}
  save.stars[id]={count:1,date:new Date(+now+9*3600000).toISOString().slice(0,10)};
  return true;
}
export function load(storage){try{return parseSave(storage.getItem(saveKey));}catch{return blank();}}
export function persist(storage,data){try{storage.setItem(saveKey,JSON.stringify(data));return true;}catch{return false;}}
