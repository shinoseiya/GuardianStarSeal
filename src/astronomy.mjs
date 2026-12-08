import {location, config} from './config.mjs';
export const rad = Math.PI/180;
export const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
export const wrap = n => (n%360+360)%360;
export const delta = (a,b) => wrap(a-b+180)-180;
export const lerp = (a,b,t) => a+(b-a)*t;
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const norm = a => {const l=Math.hypot(...a)||1;return a.map(v=>v/l);};
export const vec = (az,alt) => [Math.sin(az*rad)*Math.cos(alt*rad),Math.sin(alt*rad),Math.cos(az*rad)*Math.cos(alt*rad)];
export const horizontal = v => ({az:wrap(Math.atan2(v[0],v[2])/rad),alt:Math.atan2(v[1],Math.hypot(v[0],v[2]))/rad});
export const basis = (a,p) => ({f:vec(a,p),r:vec(a+90,0),u:vec(a,p+90)});
export const project = (v,b) => {
  const z=dot(v,b.f);
  return z>.00001 ? {x:dot(v,b.r)/z,y:-dot(v,b.u)/z,z} : null;
};
export const angular = (a,b) => Math.acos(clamp(dot(a,b),-1,1))/rad;
export const center = vectors => norm(vectors.reduce((a,v)=>a.map((x,i)=>x+v[i]),[0,0,0]));
export const jd = ms => ms/86400000+2440587.5;
export function sidereal(ms, lon=location.lon) {
  const d=jd(ms)-2451545, t=d/36525;
  return wrap(280.46061837+360.98564736629*d+.000387933*t*t-t*t*t/38710000+lon);
}
// IAU 1976 precession, J2000 mean equator/equinox to mean equator of date.
export function equatorialOfDate(ra,dec,ms) {
  const t=(jd(ms)-2451545)/36525;
  const zeta=(2306.2181*t+.30188*t*t+.017998*t*t*t)/3600*rad;
  const z=(2306.2181*t+1.09468*t*t+.018203*t*t*t)/3600*rad;
  const theta=(2004.3109*t-.42665*t*t-.041833*t*t*t)/3600*rad;
  const a=ra*rad+zeta,d=dec*rad;
  const x=Math.cos(theta)*Math.cos(d)*Math.cos(a)-Math.sin(theta)*Math.sin(d);
  const y=Math.cos(d)*Math.sin(a);
  const up=Math.sin(theta)*Math.cos(d)*Math.cos(a)+Math.cos(theta)*Math.sin(d);
  return [wrap((Math.atan2(y,x)+z)/rad),Math.asin(clamp(up,-1,1))/rad];
}
export function transform(ms, lat=location.lat, lon=location.lon) {
  const lst=sidereal(ms,lon)*rad, sl=Math.sin(lat*rad), cl=Math.cos(lat*rad);
  return ([ra,dec])=>{
    const h=lst-ra*rad, d=dec*rad, sd=Math.sin(d), cd=Math.cos(d), ch=Math.cos(h);
    return [-cd*Math.sin(h), sl*sd+cl*cd*ch, cl*sd-sl*cd*ch];
  };
}
export function sun(ms) {
  const d=jd(ms)-2451545,g=wrap(357.529+.98560028*d)*rad;
  const l=wrap(280.459+.98564736*d+1.915*Math.sin(g)+.020*Math.sin(2*g))*rad;
  const e=(23.439-.00000036*d)*rad;
  return transform(ms)([wrap(Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l))/rad),Math.asin(Math.sin(e)*Math.sin(l))/rad]);
}
export function night(date) {
  const start=Date.parse(date+'T21:00:00+09:00');
  let low=start+6*3600000, high=start+11*3600000;
  for(let i=0;i<28;i++){
    const mid=(low+high)/2;
    if(horizontal(sun(mid)).alt<-.833) low=mid;
    else high=mid;
  }
  return {start,end:high,sunrise:horizontal(sun(high)).az};
}
export function handProjection(v,yaw,lat=location.lat) {
  // North-pole azimuthal equidistant projection with the horizon as the date mask.
  const a=yaw*rad,l=lat*rad, pole=[0,Math.sin(l),Math.cos(l)];
  const e=Math.acos(clamp(dot(v,pole),-1,1)), k=e/(Math.sin(e)||1)/((90+lat)*rad);
  const meridian=-(v[1]*Math.cos(l)-v[2]*Math.sin(l))*k, east=v[0]*k;
  return {x:east*Math.cos(a)-meridian*Math.sin(a),y:-meridian*Math.cos(a)-east*Math.sin(a)};
}
export function alignment(vectors, shape, target, camera, aperture, rule=config.alignment) {
  if(!vectors.length||vectors.some(v=>v[1]<=0))return {ok:false,quality:0};
  const a=horizontal(target);
  const az=Math.abs(delta(camera.yaw,a.az))*Math.max(.18,Math.cos(a.alt*rad));
  const alt=Math.abs(camera.pitch-a.alt);
  const actual=vectors.map(v=>project(v,camera.view));
  if(actual.some((p,i)=>!p||!shape[i]||Math.hypot(p.x,p.y)>aperture*rule.aperture))return {ok:false,quality:0};
  const errors=actual.map((p,i)=>Math.hypot(p.x-shape[i].x,p.y-shape[i].y));
  const rms=Math.sqrt(errors.reduce((s,e)=>s+e*e,0)/errors.length);
  const matches=errors.filter(e=>e<=rule.perStar).length;
  const quality=clamp(1-rms/(rule.rms*1.7),0,1);
  return {ok:az<=rule.yaw&&alt<=rule.pitch&&rms<=rule.rms&&matches>=Math.max(rule.minimum,Math.ceil(errors.length*rule.fraction)),quality};
}
export function compactStarSky(width,height) {
  return Math.min(width,height)<=600;
}
export function starOpacity(alpha,compact,brightness=100) {
  return 1-(1-alpha)**((compact?3.15:1)*brightness/100);
}
export const planisphereStarOpacity=.84;
export const starSizeScale=(compact,size=100)=>(compact?2.8:1)*size/100;

export function starLight(m,bv) {
  const f=10**(-.4*m), t=bv??.55;
  let rgb;
  if(t<=.45){
    const v=clamp((t+.28)/.73,0,1);
    rgb=[lerp(.62,1,v),lerp(.75,.97,v),1];
  } else {
    const v=clamp((t-.45)/1.55,0,1);
    rgb=[1,lerp(.97,.64,v),lerp(1,.40,v)];
  }
  return {f,rgb,size:clamp(.88+1.8*f**.45,1.08,4.45),alpha:clamp(.12+.88*f**.46,.18,1)};
}
