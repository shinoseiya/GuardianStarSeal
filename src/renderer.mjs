import {config} from './config.mjs';
import {compactStarSky,planisphereStarOpacity,starOpacity,starSizeScale,basis,clamp,handProjection,horizontal,lerp,project,rad,vec,wrap,angular} from './astronomy.mjs';
import {stars,starById} from './catalog.mjs';
import {directions,enemyPath,raisedAmount,towerPosition,towerStage} from './game.mjs';
import {emblems} from '../data/emblems.mjs';
import {starFade,World} from './world.mjs';

const TAU=Math.PI*2;
const ACTIVE={warning:'#f7db74',flying:'#f78082',grace:'#ffcc80'};
const TOWER=['#78dcff','#8eb9f4','#eaa17c','#fa7967','#695557'];
const zoned=ms=>new Date(ms+9*3600000);

export function chartFrame(c,pitch) {
  const {w,h,f,cx,cy}=c, raised=raisedAmount(pitch);
  return {
    x:lerp(w*.33,cx,raised),
    y:lerp(h*.76,cy,raised),
    r:lerp(Math.min(w*.265,h*.25),c.aperture*f,raised),
    sy:lerp(.76,1,raised),
    open:raised>=config.alignment.raised
  };
}
export function handheldStarRadius(size,scale,radius) {
  const cap=clamp(radius*.0105,.45,1.05);
  const apparent=size*.49*scale;
  return .37+cap*apparent/(1.25+apparent);
}

export function inChart(point,frame) {
  return Boolean(frame)&&Math.hypot(point.x-frame.x,(point.y-frame.y)/frame.sy)<=frame.r+11;
}
const fill=(ctx,x,y,r,c)=>{if(r<=0)return;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=c;ctx.fill();};
const glow=(ctx,x,y,r,c)=>{
  if(r<=0)return;
  const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c);g.addColorStop(1,'transparent');fill(ctx,x,y,r,g);
};
const poly=(ctx,points,color,stroke,width=1)=>{
  ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));
  if(color){ctx.closePath();ctx.fillStyle=color;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
};
const type=(ctx,s,x,y,color,size=12,weight='500')=>{
  ctx.font=weight+' '+size+'px system-ui,sans-serif';ctx.textAlign='center';ctx.fillStyle=color;ctx.fillText(s,x,y);
};
export class Renderer {
  constructor(scene,overlay) {
    this.scene=scene;
    this.canvas=overlay;
    this.ctx=overlay.getContext('2d');
    this.world=new World(scene);
    this.wand=new Image();this.wand.src='./assets/wand.webp';
    this.particles=Array.from({length:430},()=>({life:0}));
    this.particleAt=0;
    this.seals=[];
    this.lastView=null;
  }
  bounds(quality) {
    const r=this.canvas.getBoundingClientRect(),w=r.width,h=r.height;
    const dpr=Math.min(devicePixelRatio||1,quality==='low'?config.lowQualityDpr:config.highQualityDpr);
    if(this.w!==w||this.h!==h||this.dpr!==dpr){
      this.w=w;this.h=h;this.dpr=dpr;
      for(const c of [this.scene,this.canvas]){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
    }
    const f=Math.min(w,h)*.5/Math.tan(config.fov*.5*rad);
    return {w,h,f,cx:w*.5,cy:h*.43,dpr,aperture:Math.min(w*.425,h*.32)/f,low:quality==='low'};
  }
  screen(v) {
    const c=this.lastView;
    if(!c)return null;
    const p=project(v,c.view);
    return p&&{x:c.cx+c.f*p.x,y:c.cy+c.f*p.y,z:p.z};
  }
  enemySize(e,p) { return clamp(e.type.size*this.lastView.f/p.z*2.45,e.c.boss?10:3.7,e.c.boss?68:31); }
  targets(g,x,y) {
    return g.enemies.flatMap(enemy=>{
      const p=this.screen(enemy.position);
      if(!p||p.x<0||p.x>this.w||p.y<0||p.y>this.h)return [];
      const radius=Math.max(24,this.enemySize(enemy,p)+14);
      return [{enemy,aim:[...enemy.position],dist:Math.hypot(x-p.x,y-p.y),radius,leeway:11,insideChart:inChart(p,this.lastChart),travel:Math.hypot(p.x-this.w*.85,p.y-this.h*.70)}];
    });
  }
  burst(x,y,color,count=24) {
    if(!Number.isFinite(x+y))return;
    for(let i=0;i<count;i++){
      const a=Math.random()*TAU,v=30+Math.random()*165,life=.24+Math.random()*.67;
      const p=this.particles[this.particleAt++%this.particles.length];
      Object.assign(p,{x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life,max:life,color,size:.6+Math.random()*2.05});
    }
  }
  feedback(event,detail,g) {
    if(event==='shot'){this.recoil=.18;return;}
    if(event==='damage'){
      this.damage=.42;
      const p=this.screen(towerPosition(detail.index));
      if(p)this.burst(p.x,p.y,'#ff9863',37);
    }
    if(event==='hit'||event==='kill'){
      const p=this.screen(detail.position);
      if(p)this.burst(p.x,p.y,event==='hit'?'#c5edff':'#ffc482',event==='hit'?6:detail.c.boss?85:27);
    }
    if(event==='seal'){
      const p=this.screen(detail.c.center);
      if(p)this.burst(p.x,p.y,'#ffdb83',detail.c.boss?125:46);
      this.seals.push({c:detail.c,until:g.elapsed+(detail.c.boss?3.25:2.25),start:g.elapsed});
    }
  }
  render(g,c,dt,title=false,settings={}) {
    c.view=basis(title?g.yaw+Math.sin(performance.now()/9200)*4:g.yaw,title?6:g.pitch);
    this.lastView=c;
    this.compactStars=compactStarSky(c.w,c.h);
    this.starScale=c.starScale=starSizeScale(this.compactStars,settings.starSize);
    c.starBrightness=settings.starBrightness;
    this.lastChart=title?null:chartFrame(c,g.pitch);
    const ctx=this.ctx,{w,h,dpr}=c;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    if(!this.world.draw(g,c,dpr))this.fallback(g,c);
    this.towers(g,c,title);
    if(title)return;
    this.enemies(g);
    this.chart(g,c);
    this.magic(g,dt,c);
  }
  fallback(g,c) {
    const ctx=this.ctx,{w,h}=c;
    const sky=ctx.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,g.dawn>.35?'#32436b':'#040918');sky.addColorStop(1,g.dawn>.35?'#bf8271':'#253b55');
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    for(let i=0;i<stars.length;i++){
      const s=stars[i],v=g.sky.positions[i],fade=starFade(s,g.dawn),p=v[1]>0&&fade>0&&this.screen(v);
      if(!p||p.x<0||p.x>w||p.y<0||p.y>h)continue;
      ctx.globalAlpha=starOpacity(s.alpha,this.compactStars,this.lastView.starBrightness)*fade;fill(ctx,p.x,p.y,s.size*.55*this.starScale,'rgb('+s.rgb.map(n=>Math.round(n*255)).join(',')+')');
    }
    ctx.globalAlpha=1;
    const horizon=this.screen(vec(g.yaw,0));
    if(horizon&&horizon.y<h){
      const land=Array.from({length:31},(_,i)=>[i*w/30,horizon.y+(Math.sin(i*.57)+Math.sin(i*.91))*h*.022]);
      poly(ctx,[...land,[w,h],[0,h]],'#13252b');
      for(let i=0;i<4;i++){
        const top=this.screen(towerPosition(i,10)),base=this.screen(towerPosition(i,0));
        if(!top||!base)continue;
        const width=c.f*5/top.z;
        poly(ctx,[[base.x-width*.65,base.y],[top.x-width*.39,top.y],[top.x+width*.39,top.y],[base.x+width*.65,base.y]],'#444957','#68717c');
      }
    }
  }
  towers(g,c,title) {
    const ctx=this.ctx;
    if(!g.hp.some(h=>h<=0)){
      const weakness=towerStage(Math.min(...g.hp));
      const a=weakness===0?.14:weakness===1?.09:weakness===2?.19:.10+.07*Math.sin(g.elapsed*17);
      for(let j=0;j<(c.low?2:4);j++){
        ctx.beginPath();
        let drawing=false;
        for(let i=0;i<=78;i++){
          const az=i/78*360, alt=5+j*11;
          const p=this.screen(vec(az,alt).map(v=>v*config.radius));
          if(!p){drawing=false;continue;}
          if(drawing)ctx.lineTo(p.x,p.y);
          else ctx.moveTo(p.x,p.y);
          drawing=true;
        }
        ctx.strokeStyle='rgba(106,185,234,'+a*(j===0?.70:.39)+')';ctx.lineWidth=.75;ctx.stroke();
      }
    }
    if(!g.hp.some(h=>h<=0)&&!c.low){
      for(let az=0;az<180;az+=45){
        const points=[];
        ctx.beginPath();
        for(let i=0;i<=30;i++){
          const v=vec(i<=15?az:az+180,(i<=15?i:30-i)*6).map(n=>n*config.radius);
          const p=this.screen(v);
          if(p){
            if(points.length&&points[points.length-1])ctx.lineTo(p.x,p.y);
            else ctx.moveTo(p.x,p.y);
          }
          points.push(p);
        }
        ctx.strokeStyle='rgba(112,192,234,.07)';ctx.lineWidth=.65;ctx.stroke();
      }
    }
    for(let i=0;i<4;i++){
      const p=this.screen(towerPosition(i));
      if(!p||p.x<-25||p.x>c.w+25||p.y<-25||p.y>c.h+25)continue;
      const stage=towerStage(g.hp[i]), r=clamp(c.f/p.z*1.79,4,17);
      const pulse=[.91,.52+.15*Math.sin(g.elapsed*8+i),.60+.17*Math.sin(g.elapsed*12+i),.51+.42*Math.sin(g.elapsed*18+i),.17][stage];
      const color=TOWER[stage];
      ctx.globalAlpha=pulse;
      glow(ctx,p.x,p.y,r*5.25,color+'66');
      poly(ctx,[[p.x,p.y-r*1.55],[p.x+r*.72,p.y],[p.x,p.y+r],[p.x-r*.72,p.y]],color,'#d6edff',.85);
      poly(ctx,[[p.x,p.y-r*1.55],[p.x+r*.72,p.y],[p.x,p.y+r]],'#39547b88');
      ctx.beginPath();ctx.ellipse(p.x,p.y+r*.26,r*1.73,r*.33,-.2,0,TAU);ctx.strokeStyle=color+'99';ctx.stroke();
      ctx.globalAlpha=1;
      if(stage>=2){
        poly(ctx,[[p.x+r*.45,p.y+r],[p.x-r*.13,p.y+r*1.9],[p.x+r*.23,p.y+r*2.5],[p.x-r*.38,p.y+r*3.7]],null,color+'99',stage>=3?1.6:1);
        const p2=this.screen(vec(i*90+5,14).map(v=>v*config.radius));
        if(p2)poly(ctx,[[p2.x,p2.y],[p2.x+6,p2.y+15],[p2.x-3,p2.y+20],[p2.x+9,p2.y+35]],null,color+'71',1);
      }
      if(!title){
        const y=p.y+r*3.2;
        ctx.fillStyle='#07101cda';ctx.fillRect(p.x-14,y-13,28,20);
        type(ctx,directions[i],p.x,y+2,color,12,'700');
      }
    }
  }
  enemies(g) {
    const ctx=this.ctx;
    for(const e of g.enemies){
      const p=this.screen(e.position);
      if(!p||p.x<-190||p.x>this.w+190||p.y<-190||p.y>this.h+190)continue;
      const q=this.screen(enemyPath(e,clamp(e.t-.065,0,1)));
      const dx=(q?.x??p.x)-p.x,dy=(q?.y??p.y-40)-p.y;
      const angle=Math.hypot(dx,dy)>1?Math.atan2(dy,dx):-1;
      const r=this.enemySize(e,p),col=e.type.color;
      const trail=clamp(r*(e.c.boss?8.8:7.8)+12,35,e.c.boss?260:145);
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);
      for(let i=0;i<3;i++){
        const len=trail*(1-i*.17);
        const g=ctx.createLinearGradient(0,0,len,0);
        g.addColorStop(0,col+'ee');g.addColorStop(.22,col+(i?'86':'4a'));g.addColorStop(1,'transparent');
        ctx.beginPath();ctx.moveTo(-r*.7,0);ctx.bezierCurveTo(r*1.9,-r*(.65+i*.18),len*.7,-r*.45,len,r*.28*(i-1));
        ctx.bezierCurveTo(len*.68,r*.29,len*.20,r*(1.15-i*.3),-r*.7,0);ctx.fillStyle=g;ctx.fill();
      }
      for(let i=0;i<(e.c.boss?26:12);i++){
        const a=(i*.618+g.elapsed*(.7+(i%5)*.11))%1,j=Math.sin(i*71+g.elapsed*5)*r*.83;
        ctx.globalAlpha=(1-a)*.76;fill(ctx,trail*a,j*(.8+a),Math.max(.6,(1-a)*(i%3+1)),i%3?col:'#ffedd1');
      }
      ctx.globalAlpha=1;ctx.restore();
      glow(ctx,p.x,p.y,r*3.1,col+'9c');
      const core=ctx.createRadialGradient(p.x-r*.20,p.y-r*.21,.2,p.x,p.y,r*1.05);
      core.addColorStop(0,e.hit>0?'white':'#fff2c9');core.addColorStop(.33,e.c.boss?'#ffbc87':'#fff4db');core.addColorStop(.69,col);core.addColorStop(1,e.c.boss?'#3d0b17':'#85322d');
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);
      const outline=Array.from({length:11},(_,i)=>{
        const a=i*TAU/11, k=1+.11*Math.sin(i*13.8+g.elapsed*14);return [p.x+Math.cos(a)*r*k,p.y+Math.sin(a)*r*k*.77];
      });
      ctx.translate(-p.x,-p.y);poly(ctx,outline,core);ctx.restore();
      const width=e.c.boss?76:31, y=p.y-r-10;
      ctx.fillStyle='#101222';ctx.fillRect(p.x-width/2,y,width,3);
      ctx.fillStyle=col;ctx.fillRect(p.x-width/2,y,width*Math.max(0,e.hp/e.max),3);
      if(e.c.boss)type(ctx,'大魔物',p.x,y-5,'#ffb19c',12,'700');
    }
  }
  figure(c,g,projector,color,active,reveal=Infinity,drawStars=true) {
    const ctx=this.ctx;let k=0;
    for(const path of c.paths){
      let prev=null;
      ctx.beginPath();
      for(const id of path){
        const v=g.sky.get(id),p=v[1]>0?projector(v):null;
        if(p&&k<reveal){
          if(prev)ctx.lineTo(p.x,p.y);
          else ctx.moveTo(p.x,p.y);
          k++;
        }
        prev=p;
      }
      ctx.strokeStyle=color;ctx.lineWidth=active?1.25:.64;ctx.stroke();
    }
    if(!drawStars)return;
    c.ids.forEach((id,i)=>{
      if(i>=reveal)return;
      const v=g.sky.get(id),p=v[1]>0?projector(v):null;
      if(!p||Math.abs(p.x)>this.w*1.5||Math.abs(p.y)>this.h*1.5)return;
      const star=starById.get(id), opacity=ctx.globalAlpha;
      if(active)glow(ctx,p.x,p.y,4+star.size*2,color+'85');
      const brightness=starOpacity(star.alpha,this.compactStars,this.lastView.starBrightness);
      ctx.globalAlpha=opacity*(active?.65+.35*brightness:brightness);
      fill(ctx,p.x,p.y,star.size*(active?.73:.48)*this.starScale,active?color:'#cadbf1');
      ctx.globalAlpha=opacity;
    });
  }
  chart(g,c) {
    const ctx=this.ctx,{h,f}=c,{x,y,r,sy,open}=this.lastChart;
    const target=g.selected;
    ctx.save();ctx.translate(x,y);ctx.scale(1,sy);
    const rim=ctx.createLinearGradient(-r,-r,r,r);
    rim.addColorStop(0,'#a88a55');rim.addColorStop(.16,'#ddc491');rim.addColorStop(.32,'#514128');
    rim.addColorStop(.52,'#998057');rim.addColorStop(.71,'#241d17');rim.addColorStop(.89,'#8e744e');rim.addColorStop(1,'#cfb783');
    ctx.beginPath();ctx.arc(0,0,r+11,0,TAU);ctx.arc(0,0,r-11,0,TAU,true);
    ctx.shadowColor='#000b';ctx.shadowBlur=15;ctx.fillStyle=rim;ctx.fill('evenodd');ctx.shadowBlur=0;
    for(const [rd,col,width] of [[r+9,'#412e21',2],[r+6,'#e4c996',.6],[r-4,'#1d1e25',2.1],[r-9,'#dfbe79',.7]]){
      ctx.beginPath();ctx.arc(0,0,rd,0,TAU);ctx.strokeStyle=col;ctx.lineWidth=width;ctx.stroke();
    }
    const date=zoned(g.ms),mt=date.getUTCMonth(),hour=date.getUTCHours()+date.getUTCMinutes()/60;
    for(let i=0;i<96;i++){
      const a=i*TAU/96;
      const c0=i%4===0?'#f1d7a8':'#e4bb7883';
      poly(ctx,[[Math.sin(a)*(r+4),-Math.cos(a)*(r+4)],[Math.sin(a)*(r+(i%4===0?-3:1)),-Math.cos(a)*(r+(i%4===0?-3:1))]],null,c0,i%4===0?.85:.52);
      if(i%8===0){
        const m=(mt+date.getUTCDate()/31)*TAU/12, a0=a-m;
        type(ctx,String(i/8+1),Math.sin(a0)*(r+6),-Math.cos(a0)*(r+6)+2,'#291f15',6,'800');
      }
      if(i%16===0){
        const a0=a-hour*TAU/24;
        type(ctx,String(i/4).padStart(2,'0'),Math.sin(a0)*(r-7),-Math.cos(a0)*(r-7)+2,'#ffecbc',7,'700');
      }
    }
    for(let i=0;i<4;i++){
      const a=i*TAU/4,px=Math.cos(a)*(r+8),py=Math.sin(a)*(r+8);
      fill(ctx,px,py,4,'#4c3822');fill(ctx,px-.5,py-.6,2.1,'#bb995d');
    }
    const glass=ctx.createLinearGradient(-r,-r,r,r);
    glass.addColorStop(0,open?'#86cce02a':'#13314be9');glass.addColorStop(.52,open?'#18315709':'#07172be7');glass.addColorStop(1,open?'#8edcf528':'#163047e3');
    fill(ctx,0,0,r-10,glass);
    ctx.save();ctx.beginPath();ctx.arc(0,0,r-11,0,TAU);ctx.clip();
    if(!open){
      const map=v=>{const p=handProjection(v,g.yaw);return {x:p.x*(r-17),y:p.y*(r-17)};};
      ctx.beginPath();
      for(let i=0;i<=72;i++){
        const q=map(vec(i*5,0));if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);
      }
      ctx.strokeStyle='#7aabd578';ctx.lineWidth=.9;ctx.stroke();
      for(const a of [0,90,180,270]){
        const q=map(vec(a,0)),middle=map(vec(a,37));
        poly(ctx,[[q.x,q.y],[middle.x,middle.y]],null,'#91b9d031',.65);
        type(ctx,directions[a/90],q.x,q.y+(q.y>0?1:2),'#f3d7a0',11,'700');
      }
      const keys=new Set(), highlights=new Map();
      for(const con of [...g.active,...g.ordinary]){
        if(keys.has(con.id))continue;keys.add(con.id);
        const col=con.sunken?'#69819b66':ACTIVE[con.state];
        const active=Boolean(ACTIVE[con.state])&&!con.sunken;
        ctx.globalAlpha=planisphereStarOpacity*(active?.65+.35*Math.sin(g.elapsed*9+1):1);
        this.figure(con,g,map,active?col:'#719bbb58',active,Infinity,false);
        if(active){
          for(const id of con.ids)if(!highlights.has(id))highlights.set(id,col);
          const p=map(con.center);
          type(ctx,con.name,p.x,p.y+13,col,Math.max(8,Math.min(11,r*.111)),'700');
        }
        ctx.globalAlpha=1;
      }
      // Plot each catalog star once on the handheld chart, with no halo.
      const pulse=.65+.35*Math.sin(g.elapsed*9+1);
      for(let i=0;i<stars.length;i++){
        const s=stars[i],v=g.sky.positions[i];
        if(v[1]<=0||(!s.exception&&s.mag>config.visualMagnitude))continue;
        const p=map(v),color=highlights.get(s.id);
        if(Math.hypot(p.x,p.y)>r-10)continue;
        const brightness=starOpacity(s.alpha,this.compactStars,this.lastView.starBrightness);
        ctx.globalAlpha=planisphereStarOpacity*(color?pulse*(.65+.35*brightness):brightness);
        const dot=handheldStarRadius(s.size,this.starScale,r)*(color?1.12:1);
        fill(ctx,p.x,p.y,dot,color||'#cfdef2');
      }
      ctx.globalAlpha=1;
    }else{
      const p0=target&&angular(target.center,c.view.f)<49?target:null;
      if(p0){
        const map=v=>{const p=project(v,p0.template);return p&&{x:p.x*f,y:p.y*f/sy};};
        const col=ACTIVE[p0.state]||'#c7d7ef';
        ctx.globalAlpha=planisphereStarOpacity*(.62+.38*Math.max(g.quality,.35+.32*Math.sin(g.elapsed*8)));
        this.figure(p0,g,map,col,true);
        ctx.globalAlpha=1;
      }
      poly(ctx,[[-8,0],[-3,0]],null,'#d7e5ed83',1);
      poly(ctx,[[3,0],[8,0]],null,'#d7e5ed83',1);
      poly(ctx,[[0,-8],[0,-3]],null,'#d7e5ed83',1);
      poly(ctx,[[0,3],[0,8]],null,'#d7e5ed83',1);
      if(g.lock>0){
        ctx.beginPath();ctx.arc(0,0,r-14,-Math.PI/2,-Math.PI/2+TAU*g.lock);
        ctx.strokeStyle='#ffe0a2';ctx.lineWidth=3;ctx.stroke();
      }
    }
    ctx.restore();
    ctx.restore();
    if(open&&target&&angular(target.center,c.view.f)<49){
      const tx=Math.min(h*.81,y+r+26);
      ctx.fillStyle='#071422da';ctx.fillRect(x-92,tx-14,184,24);
      type(ctx,target.name+(target.boss?'・大魔物':''),x,tx+2,'#f2deb3',12,'700');
    }
  }
  magic(g,dt,c) {
    const ctx=this.ctx,{w,h}=c;
    this.recoil=Math.max(0,(this.recoil||0)-dt);
    this.damage=Math.max(0,(this.damage||0)-dt);
    const ww=Math.min(w*.245,h*.28),wh=ww*1.83, wx=w-ww*1.10, wy=h*.88-wh+this.recoil*45;
    const sx=wx+ww*.87,sy=wy+wh*.137;
    if(this.wand.complete&&this.wand.naturalWidth)ctx.drawImage(this.wand,wx,wy,ww,wh);
    else poly(ctx,[[wx,wy+wh],[sx,sy],[sx+8,sy+6],[wx+14,wy+wh]],'#332c2e','#9c845b',3);
    if(this.recoil>0)glow(ctx,sx,sy,35,'#a6e3ffbd');
    for(const bolt of g.being){
      if(bolt.age<bolt.delay)continue;
      const moving=bolt.target&&this.screen(bolt.target.enemy.position);
      const target=moving||bolt.point;
      const t=clamp((bolt.age-bolt.delay)/bolt.travel,0,1),q=Math.max(0,t-.32);
      const at=a=>[lerp(sx,target.x,a),lerp(sy,target.y,a)-Math.sin(a*Math.PI)*14];
      const p=at(t);
      ctx.globalAlpha=bolt.done?.46:.9;
      poly(ctx,[at(q),p],null,'#66bbfc8a',6);
      poly(ctx,[at(q),p],null,'#e1f5ff',1.55);
      glow(ctx,p[0],p[1],10,'#aaddffa0');
      ctx.globalAlpha=1;
    }
    this.seals=this.seals.filter(s=>g.elapsed<s.until);
    for(const s of this.seals){
      const age=g.elapsed-s.start,p=this.screen(s.c.center);
      if(!p)continue;
      const color=s.c.boss?'#fff0a5':'#ffdf90';
      const fade=clamp((s.until-g.elapsed)*1.36,0,1);
      ctx.globalAlpha=fade;
      if(age<.44){
        const end=clamp(age/.24,0,1);
        poly(ctx,[[c.cx,c.cy+24],[lerp(c.cx,p.x,end),lerp(c.cy+24,p.y,end)]],null,color,3);
      }
      const reveal=age<.9?1+age*18:Infinity;
      this.figure(s.c,g,v=>this.screen(v),color,true,reveal);
      if(age>.55){
        const r=(s.c.boss?64:45)*(1+Math.min(age-.55,1)*.52);
        ctx.globalAlpha=fade*.45;
        ctx.beginPath();ctx.arc(p.x,p.y,r,0,TAU);ctx.strokeStyle=color;ctx.lineWidth=.8;ctx.stroke();
        glow(ctx,p.x,p.y,r*1.55,color+'68');
        ctx.globalAlpha=fade*.82;
        ctx.save();ctx.translate(p.x-r*.55,p.y-r*.55);ctx.scale(r*1.1/64,r*1.1/64);
        ctx.strokeStyle=color;ctx.lineWidth=1.55;ctx.stroke(new Path2D(emblems[s.c.id]));ctx.restore();
      }
      ctx.globalAlpha=1;
    }
    for(const p of this.particles){
      if(p.life<=0)continue;
      p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=54*dt;
      ctx.globalAlpha=Math.max(0,p.life/p.max);fill(ctx,p.x,p.y,p.size,p.color);
    }
    ctx.globalAlpha=1;
    if(this.damage){
      ctx.strokeStyle='rgba(245,83,54,'+this.damage*.79+')';ctx.lineWidth=13;ctx.strokeRect(0,0,w,h);
    }
  }
}
