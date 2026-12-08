import {compactStarSky,starOpacity,starSizeScale} from './astronomy.mjs';
import {config} from './config.mjs';
import {dot,rad,vec} from './astronomy.mjs';
import {towerPosition} from './game.mjs';
import {stars} from './catalog.mjs';

const vertex = `
attribute vec3 p; attribute vec4 c; attribute float m;
uniform vec3 forward, rightward, upward;
uniform vec2 scale, shift;
varying vec3 world; varying vec4 color; varying float mat;
void main(){
 world=p;color=c;mat=m;
 float d=dot(p,forward);
 gl_Position=vec4(dot(p,rightward)*scale.x+shift.x*d,dot(p,upward)*scale.y+shift.y*d,d-1.1,d);
}`;
const fragment = `
precision highp float;
varying vec3 world; varying vec4 color; varying float mat;
uniform float dawn;
float noise(vec2 x){return fract(sin(dot(x,vec2(127.1,311.7)))*43758.5453);}
void main(){
 vec3 col=color.rgb;
 if(mat>.5&&mat<2.5){
   vec2 g=vec2(world.x*.72+world.z*.72,world.y);
   if(mat>1.5)g=world.xz*.65;
   g.y*=2.;
   g.x+=mod(floor(g.y),2.)*.5;
   vec2 f=fract(g);
   float mortar=smoothstep(.014,.08,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
   col*=mix(.59,.91+.24*noise(floor(g)),mortar);
   col+=.024*(noise(floor(world.xz*15.+world.y*28.))-.5);
 }
 if(mat>2.5&&mat<3.5){
   vec2 g=vec2((world.x+world.z)*3.,world.y*4.);
   col*=.8+.2*smoothstep(0.,.13,fract(g.x+floor(g.y)*.5));
 }
 float fog=smoothstep(39.,235.,length(world.xz))*.71;
 vec3 haze=mix(vec3(.045,.073,.105),vec3(.21,.26,.34),dawn);
 if(mat<3.5){
   float a=atan(world.x,world.z);
   float lamp=abs(mod(a,0.5235988)-0.2617994)*10.8;
   float light=exp(-.36*length(vec3(lamp,length(world.xz)-10.8,world.y+.15)));
   col*=1.+.53*dawn;
   col+=col*vec3(1.34,.67,.18)*light*.86;
   col=mix(col,haze,fog);
 }
 gl_FragColor=vec4(col,color.a);
}`;
const skyVertex=`
attribute vec2 p;
varying vec2 xy;
void main(){xy=p;gl_Position=vec4(p,.99,1.);}
`;
const skyFragment=`
precision mediump float;
varying vec2 xy;
uniform vec3 forward,rightward,upward,sunrise;
uniform vec2 scale,shift;
uniform float dawn,time;
float h(vec2 p){return fract(sin(dot(p,vec2(139.12,41.73)))*7919.3);}
float n(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){
 vec3 v=normalize(forward+rightward*((xy.x-shift.x)/scale.x)+upward*((xy.y-shift.y)/scale.y));
 float alt=clamp(v.y,0.,1.);
 float groundGlow=pow(1.-alt,5.7);
 vec3 color=mix(vec3(.016,.029,.059),vec3(.075,.129,.202),groundGlow);
 color+=.012*vec3(.57,.64,1.)*n(v.xz*4.5+v.y*2.);
 vec2 q=v.xz/(v.y+.65)*vec2(8.,11.)+time*.003;
 float cloud=smoothstep(.48,.82,n(q)*.65+n(q*2.23)*.24+n(q*4.9)*.11);
 color+=vec3(.037,.045,.068)*cloud*groundGlow;
 color=mix(color,vec3(.14,.23,.38)+vec3(.27,.13,.06)*groundGlow,dawn*.78);
 color+=vec3(.42,.19,.08)*pow(max(0.,dot(v,sunrise)),5.)*dawn*(.38+.62*groundGlow);
 gl_FragColor=vec4(color,1.);
}`;
const starVertex=`
attribute vec3 p; attribute vec4 c; attribute float m;
uniform vec3 forward,rightward,upward;
uniform vec2 scale,shift;
varying vec4 color;
void main(){
 color=c;float d=dot(p,forward);
 gl_Position=vec4(dot(p,rightward)*scale.x+shift.x*d,dot(p,upward)*scale.y+shift.y*d,.97*d,d);
 gl_PointSize=m;
}`;
const starFragment=`
precision mediump float;
varying vec4 color;
void main(){
 float d=length(gl_PointCoord-.5)*2.;
 float light=exp(-d*d*13.)*.85+max(0.,1.-d)*.28;
 gl_FragColor=vec4(color.rgb,color.a*light*(1.-smoothstep(.83,1.,d)));
}`;

const rgb=hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const shade=(hex,k)=>rgb(hex).map(x=>x*k);
let seed=201;
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
function mesh() {
  const data=[];
  function tri(a,b,c,col,mat=0) {for(const v of [a,b,c])data.push(...v,...col,1,mat);}
  function quad(a,b,c,d,col,mat=0) {tri(a,b,c,col,mat);tri(a,c,d,col,mat);}
  function box(x,y,z,w,h,d,hex,mat=0) {
    const a=[x-w/2,y,z-d/2],b=[x+w/2,y,z-d/2],c=[x+w/2,y,z+d/2],e=[x-w/2,y,z+d/2];
    const t=[a,b,c,e].map(v=>[v[0],v[1]+h,v[2]]);
    for(const [i,k] of [[0,.78],[1,.65],[2,1],[3,.86]])quad([a,b,c,e][i],[a,b,c,e][(i+1)%4],t[(i+1)%4],t[i],shade(hex,k),mat);
    quad(...t,shade(hex,1.24),mat);
  }
  function tube(x,y,z,r1,r2,h,hex,mat,n=10) {
    const at=(i,r,z0)=>[x+Math.cos((i+.5)*Math.PI*2/n)*r,z0,z+Math.sin((i+.5)*Math.PI*2/n)*r];
    for(let i=0;i<n;i++){
      const a=at(i,r1,y),b=at(i+1,r1,y),c=at(i+1,r2,y+h),d=at(i,r2,y+h);
      quad(a,b,c,d,shade(hex,.75+.25*Math.cos(i/n*6.28-.8)),mat);
      tri([x,y+h,z],c,d,shade(hex,1.05),mat);
    }
  }
  return {data,tri,quad,box,tube};
}
function village() {
  const m=mesh(), y=-config.eye;
  m.quad([-250,y,-250],[250,y,-250],[250,y,250],[-250,y,250],rgb('172123'),2);
  for(const isNS of [true,false]){
    const p=(edge,depth)=>isNS?[edge,y+.035,depth]:[depth,y+.035,edge];
    m.quad(p(-2.5,-57),p(2.5,-57),p(2.5,57),p(-2.5,57),rgb('344049'),2);
    for(let j=-56;j<57;j+=2){
      m.box(isNS?2.65:j,y,isNS?j:2.65,.2,.17,.25,'596067',1);
      m.box(isNS?-2.65:j,y,isNS?j:-2.65,.2,.17,.25,'596067',1);
    }
  }
  m.tube(0,y-.01,0,7.5,7.45,.09,'3a424a',2,24);
  for(let line=0;line<3;line++){
    const r=120+line*51, n=75, points=Array.from({length:n},(_,i)=>(
      9+line*3.5+Math.sin(i*.36+line)*5+Math.sin(i*.83+line*5)*3+rand()*3
    ));
    for(let i=0;i<n;i++){
      const p=(j,h)=>[r*Math.cos(j/n*6.2831853),h+y,r*Math.sin(j/n*6.2831853)];
      const shadeR=.79+rand()*.17, j=(i+1)%n;
      m.quad(p(i,-1),p(i+1,-1),p(i+1,points[j]),p(i,points[i]),shade(['14252b','213140','29394a'][line],shadeR));
    }
  }
  for(let q=0;q<4;q++){
    for(let i=0;i<11;i++){
      const a=(q*90+16+rand()*56)*rad, r=17+i*3.5+rand()*11;
      const x=Math.sin(a)*r,z=Math.cos(a)*r;
      const w=3+rand()*4,d=3+rand()*4,h=2.5+rand()*3,t=h+1.5+rand()*1.55;
      const wall=['3e3a30','4d4436','4b504a','5c5140'][i%4];
      m.box(x,y,z,w,h,d,wall,1);
      const A=[x-w*.57,y+h,z-d*.59],B=[x+w*.57,y+h,z-d*.59],C=[x+w*.57,y+h,z+d*.59],D=[x-w*.57,y+h,z+d*.59];
      const E=[x,y+t,z-d*.59], F=[x,y+t,z+d*.59];
      m.quad(A,D,F,E,rgb('242b33'),3);m.quad(E,F,C,B,rgb('1e2934'),3);
      m.tri(A,B,E,shade(wall,.7),1);m.tri(D,C,F,rgb(wall),1);
      m.box(x+w*.28,y+h,z-d*.19,.58,2.25,.58,'414144',1);
      for(const s of [-1,1]){
        m.box(x,y+.94,z+s*(d*.5+.035),w*.59,1.31,.07,'2f2420');
        m.box(x-w*.13,y+1.10,z+s*(d*.5+.087),.55,.88,.055,i%3?'d5a458':'6b563d',4);
        m.box(x+w*.13,y+1.10,z+s*(d*.5+.087),.55,.88,.055,'ad7940',4);
        m.box(x+s*(w*.5+.042),y+1.3,z,.075,1.08,.65,'b17d4a',4);
        m.box(x-w*.32,y+h-1.3,z+s*(d*.5+.034),.14,1.4,.08,'312923');
        m.box(x+w*.32,y+h-1.3,z+s*(d*.5+.034),.14,1.4,.08,'312923');
      }
    }
  }
  for(let i=0;i<115;i++){
    const a=rand()*6.2831853,r=65+rand()*55,x=Math.sin(a)*r,z=Math.cos(a)*r,h=2.8+rand()*6.1;
    m.tube(x,y,z,.26,.22,h*.76,'263534',0,5);
    for(let j=0;j<3;j++)m.tube(x,y+h*(.23+j*.19),z,h*(.23-j*.045),.01,h*.43,['142c2b','172d2e','1d3537'][j],0,6);
  }
  for(let i=0;i<4;i++){
    const [x,,z]=towerPosition(i);
    m.tube(x,y,z,4.4,3.8,1.3,'626b73',1,12);
    m.tube(x,y+1.25,z,3.45,2.4,7.4,'525a65',1,12);
    for(let j=0;j<3;j++)m.tube(x,y+2.2+j*2.55,z,3.28-j*.36,3.24-j*.36,.24,'626b78',1,12);
    m.tube(x,y+8.6,z,3.28,3.32,.61,'68717d',1,12);
    m.tube(x,y+9.2,z,3.08,2.65,.56,'444e5c',1,12);
    m.tube(x,y+9.74,z,2.66,2.40,.32,'637281',1,12);
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4;
      const px=x+Math.cos(a)*2.86,pz=z+Math.sin(a)*2.86;
      m.box(px,y+9.7,pz,.88,1,.88,'5b6571',1);
      const wx=x+Math.cos(a)*2.63,wz=z+Math.sin(a)*2.63;
      if(j%2===0)m.box(wx,y+5.55,wz,Math.abs(Math.sin(a))>.5?.43:.13,1.31,Math.abs(Math.cos(a))>.5?.43:.13,'536f7c',4);
    }
  }
  for(let i=0;i<12;i++){
    const a=(i*30+15)*rad,x=Math.sin(a)*10.8,z=Math.cos(a)*10.8;
    m.box(x,y,z,.22,2.65,.22,'3d3227');
    m.box(x,y+2.53,z,.55,.10,.55,'393339');
    m.box(x,y+2.63,z,.36,.36,.36,'e0aa60',4);
    for(const signX of [-1,1])for(const signZ of [-1,1]){
      m.box(x+signX*.19,y+2.62,z+signZ*.19,.058,.39,.058,'423526');
    }
    m.tube(x,y+2.99,z,.38,.2,.22,'4d4844',0,4);
    m.box(x,y+3.07,z,.65,.12,.65,'52443b');
  }
  return new Float32Array(m.data);
}
function program(gl,vs,fs) {
  function shader(type,src){
    const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;
  }
  const p=gl.createProgram();
  gl.attachShader(p,shader(gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const attrs=Object.fromEntries(['p','c','m'].map(k=>[k,gl.getAttribLocation(p,k)]));
  const uniforms=Object.fromEntries(['forward','rightward','upward','scale','shift','dawn','sunrise','time'].map(k=>[k,gl.getUniformLocation(p,k)]));
  return {p,attrs,uniforms};
}
export class World {
  constructor(canvas) {
    this.canvas=canvas;
    this.geometry=village();
    this.initialize();
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.gl=null;});
    canvas.addEventListener('webglcontextrestored',()=>this.initialize());
  }
  initialize() {
    const gl=this.canvas.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:false});
    if(!gl)return;
    try{
      this.land=program(gl,vertex,fragment);this.sky=program(gl,skyVertex,skyFragment);this.star=program(gl,starVertex,starFragment);
      this.gl=gl;
      this.quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      this.static=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.static);gl.bufferData(gl.ARRAY_BUFFER,this.geometry,gl.STATIC_DRAW);
      this.dynamic=gl.createBuffer();
      this.starData=new Float32Array(stars.length*8);
      gl.clearColor(.02,.04,.08,1);
    }catch(error){console.warn(error);this.gl=null;}
  }
  uniforms(program,g,c) {
    const gl=this.gl, u=program.uniforms;
    gl.useProgram(program.p);
    gl.uniform3fv(u.forward,c.view.f);gl.uniform3fv(u.rightward,c.view.r);gl.uniform3fv(u.upward,c.view.u);
    gl.uniform2f(u.scale,2*c.f/c.w,2*c.f/c.h);gl.uniform2f(u.shift,2*c.cx/c.w-1,1-2*c.cy/c.h);
    gl.uniform1f(u.dawn,g.dawn);gl.uniform1f(u.time,g.elapsed);gl.uniform3fv(u.sunrise,vec(g.night.sunrise,0));
  }
  attrs(p) {
    const gl=this.gl;
    for(const [k,size,offset] of [['p',3,0],['c',4,12],['m',1,28]]){
      const a=p.attrs[k];
      if(a<0)continue;
      gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,32,offset);
    }
  }
  draw(g,c,dpr) {
    const gl=this.gl;
    if(!gl)return false;
    gl.viewport(0,0,this.canvas.width,this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
    this.uniforms(this.sky,g,c);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);gl.enableVertexAttribArray(this.sky.attrs.p);
    gl.vertexAttribPointer(this.sky.attrs.p,2,gl.FLOAT,false,0,0);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    const buf=this.starData;
    let n=0;
    const dawn=g.dawn,compact=compactStarSky(c.w,c.h),sizeScale=starSizeScale(compact);
    for(let i=0;i<stars.length;i++){
      const s=stars[i],v=g.sky.positions[i],fade=starFade(s,dawn);
      if(v[1]<=0||fade<=0||dot(v,c.view.f)<=0)continue;
      const a=starOpacity(s.alpha,compact)*fade*Math.min(1,.62+v[1]*1.9);
      buf.set([v[0],v[1],v[2],...s.rgb,a,s.size*3.4*dpr*sizeScale],n);n+=8;
    }
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    this.uniforms(this.star,g,c);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.dynamic);
    gl.bufferData(gl.ARRAY_BUFFER,buf.subarray(0,n),gl.DYNAMIC_DRAW);
    this.attrs(this.star);gl.drawArrays(gl.POINTS,0,n/8);
    gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);
    this.uniforms(this.land,g,c);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.static);this.attrs(this.land);
    gl.drawArrays(gl.TRIANGLES,0,this.geometry.length/8);
    return true;
  }
}
export function starFade(s,dawn) {
  if(!s.exception&&s.mag>config.visualMagnitude)return 0;
  const stop=(s.exception?config.maxMagnitude+.2:config.visualMagnitude+.65)-dawn*5.48;
  return Math.min(1,Math.max(0,(stop-s.mag)/.76));
}
