import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
const app=fileURLToPath(new URL('../',import.meta.url));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'starward-test-'));
const screenshotDirectory=process.env.STARWARD_TEST_SCREENSHOTS;
const shell=process.env.STARWARD_BROWSER||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'chromium');
const server=spawn(process.execPath,['serve.mjs'],{cwd:app,env:{...process.env,PORT:'0',STARWARD_HOST:'127.0.0.1'},stdio:'pipe',windowsHide:true});
let serverUrl='';
server.stdout.on('data',s=>{serverUrl=String(s).trim();});
const chromeArgs=['--headless=new','--remote-debugging-port=0','--use-gl=angle','--use-angle=swiftshader',
 '--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run','--no-proxy-server',
 '--user-data-dir='+profile,'about:blank'];
if(process.env.STARWARD_TEST_NO_SANDBOX==='1')chromeArgs.unshift('--no-sandbox');
const chrome=spawn(shell,chromeArgs,{stdio:'pipe',windowsHide:true});
let chromeLog='';
server.stderr.on('data',s=>console.log('server',String(s)));
chrome.stderr.on('data',s=>chromeLog=(chromeLog+String(s)).slice(-8000));
chrome.on('error',e=>chromeLog+=String(e));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function retry(fn) {
 for(let i=0;i<48;i++){try{const r=await fn();if(r)return r;}catch{}await wait(250);}
 throw Error('timeout. Chrome log: '+chromeLog.slice(0,2100));
}
let ws;
try{
 const port=await retry(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]);
 const pages=await retry(async()=>{
   const p=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
   return p.find(t=>t.type==='page');
 });
 await retry(async()=>serverUrl&&(await fetch(serverUrl)).ok);
 ws=new WebSocket(pages.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let id=0;const queue=new Map(),errors=[];
 ws.onmessage=e=>{
  const p=JSON.parse(e.data);
  if(p.id){const [r,j]=queue.get(p.id)||[];queue.delete(p.id);if(p.error)j?.(Error(JSON.stringify(p.error)));else r?.(p.result);}
  if(p.method==='Runtime.exceptionThrown')errors.push(p.params.exceptionDetails.exception?.description||p.params.exceptionDetails.text);
  if(p.method==='Log.entryAdded'&&p.params.entry.level==='error')console.log('browser',p.params.entry.text);
 };
 const c=(method,params={})=>new Promise((r,j)=>{const n=++id;queue.set(n,[r,j]);ws.send(JSON.stringify({id:n,method,params}));});
 const ev=async expression=>{
   const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
   if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;
 };
 const shot=async name=>{
   if(screenshotDirectory)fs.writeFileSync(path.join(screenshotDirectory,name+'.png'),Buffer.from((await c('Page.captureScreenshot',{format:'png'})).data,'base64'));
 };
 await c('Runtime.enable');await c('Page.enable');await c('Network.enable');await c('Log.enable');
 await c('Emulation.setDeviceMetricsOverride',{width:1330,height:820,deviceScaleFactor:1,mobile:false});
 await c('Page.navigate',{url:serverUrl+'?debug'});
 await retry(()=>ev('!!window.starward'));
 await retry(()=>ev('!!starward.renderer.world.gl'));
 await wait(400);await shot('title-desktop');console.log('title and WebGL ready');
 const metrics=()=>ev('({mode:document.querySelector("#screen-title")?.textContent,w:innerWidth,h:innerHeight,gl:!!starward.renderer.world.gl,pitch:starward.game.pitch,yaw:starward.game.yaw})');
 assert.equal((await metrics()).mode,'星封の守護者');
 await ev('document.querySelector("[data-action=help]").click()');
 assert.equal((await metrics()).mode,'遊び方');
 await ev('document.querySelector("[data-action=menu]").click()');
 await ev('document.querySelector("[data-season=winter]").click()');
 const yaw=(await metrics()).yaw;
 await c('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
 await retry(async()=>Math.abs((await metrics()).yaw-yaw)>4);
 await c('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
 assert.ok(Math.abs((await metrics()).yaw-yaw)>4);
 await ev('document.querySelector("#pause").click()');
 const paused=await ev('starward.game.elapsed');
 await wait(260);assert.equal(await ev('starward.game.elapsed'),paused);
 await ev('document.querySelector("[data-action=resume]").click()');
 await retry(async()=>await ev('starward.game.elapsed')>paused);
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,screenOrientation:{type:'portraitPrimary',angle:0}});
 await c('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await wait(350);
 await ev('document.querySelector("#pause").click();document.querySelector("[data-action=settings]").click()');
 assert.equal(await ev('document.querySelector("#starSize-val").textContent'),'200%');
 const beforeSize=await ev('parseFloat(document.querySelectorAll("[data-magnitude]")[2].style.width)');
 await ev('for(const [id,value] of [["starSize",250],["starBrightness",125]]){const slider=document.getElementById(id);slider.value=value;slider.dispatchEvent(new Event("input",{bubbles:true}));}');
 assert.equal(await ev('document.querySelector("#starSize-val").textContent'),'250%');
 assert.ok(await ev('parseFloat(document.querySelectorAll("[data-magnitude]")[2].style.width)')>beforeSize*1.2);
 await shot('star-settings-portrait');
 await ev('document.querySelector("[data-action=settingsBack]").click();document.querySelector("[data-action=resume]").click()');
 await retry(()=>ev('starward.renderer.starScale===7&&starward.renderer.lastView.starBrightness===125'));
 await shot('play-portrait');console.log('keyboard/pause/resume, portrait');
 const touch=async (x,y)=>{
  await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 const p=(await ev('(()=>{const r=document.querySelector("[data-key=up]").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'));
 const before=(await metrics()).pitch;await touch(...p);
 assert.ok((await metrics()).pitch>before);
 await ev(`(async()=>{const {horizontal}=await import("./src/astronomy.mjs");const g=starward.game;const c=g.opening||g.candidates()[0]||g.links.find(c=>c.visible);g.elapsed=8.1;g.updateSky();g.nextWarning=Infinity;c.state="warning";c.exposed=true;c.until=g.elapsed+20;g.spawn(c);c.enemy.hp=1;const a=horizontal(c.center);g.setView(a.az,a.alt);window.testLink=c;})()`);
 await retry(()=>ev(`(()=>{const r=starward.renderer,p=r.screen(testLink.enemy.position);return p&&Math.abs(p.x-innerWidth/2)<14&&Math.abs(p.y-innerHeight*.43)<22;})()`));
 await shot('meteor-portrait');
 const pos=await ev('(()=>{const r=starward.renderer,f=r.lastChart,p=r.screen(testLink.enemy.position);const x=f.x+f.r*.72,y=f.y;return [x,y,Math.hypot(x-p.x,y-p.y)]})()');
 assert.ok(pos[2]>80,'Tap far enough from the meteor to require aim assist');
 await touch(pos[0],pos[1]);
 await retry(()=>ev('starward.game.kills===1'));
 await retry(()=>ev('testLink.state==="sealed"'));
 await shot('seal-portrait');console.log('off-center touch aim assist and automatic seal');
 const persisted=await ev('JSON.parse(localStorage.getItem("starward.progress"))');
 assert.equal(persisted.kills,1);
 assert.ok(Object.keys(persisted.stars).length>=1);
 await ev(`(async()=>{const {bossStats}=await import("./src/game.mjs");starward.game.resolve({c:{boss:true},index:0,type:bossStats(0)},false);})()`);
 assert.equal(await ev('starward.game.hp[0]'),20);
 assert.ok(await ev('document.querySelector("#notice").textContent.includes("耐久 −80")'));
 await ev('starward.game.finish("win")');
 assert.equal((await metrics()).mode,'夜明け・防衛成功');
 await shot('result-portrait');
 await ev('document.querySelector("[data-action=book]").click()');
 assert.equal((await metrics()).mode,'星座図鑑');
 const manifest=await c('Page.getAppManifest');
 assert.equal(manifest.errors.length,0);console.log('manifest parsed');
 const worker=await retry(()=>ev('!!navigator.serviceWorker.controller'));
 assert.equal(worker,true);
 await c('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 console.log('offline reload');await c('Page.reload');
 await retry(()=>ev('!!window.starward'));
 assert.equal((await metrics()).mode,'星封の守護者');
 assert.equal(await ev('JSON.parse(localStorage.getItem("starward.progress")).settings.starSize'),250);
 assert.equal(await ev('JSON.parse(localStorage.getItem("starward.progress")).settings.starBrightness'),125);
 const retained=await ev('JSON.parse(localStorage.getItem("starward.progress")).kills');
 assert.equal(retained,1);
 await ev('document.querySelector("[data-season=summer]").click()');
 assert.equal(await ev('starward.game.season'),'summer');
 await ev('Object.defineProperty(DeviceOrientationEvent,"requestPermission",{configurable:true,value:async()=>"denied"});document.querySelector("#tilt").click()');
 await retry(()=>ev('document.querySelector("#notice").textContent.includes("傾きは使えません")'));
 await ev('Object.defineProperty(DeviceOrientationEvent,"requestPermission",{configurable:true,value:async()=>"granted"});document.querySelector("#tilt").click()');
 await retry(()=>ev('document.querySelector("#tilt").getAttribute("aria-pressed")==="true"'));
 const tilt=await ev('starward.game.pitch');
 await ev('window.dispatchEvent(new DeviceOrientationEvent("deviceorientation",{beta:50,gamma:0}));window.dispatchEvent(new DeviceOrientationEvent("deviceorientation",{beta:66,gamma:0}));');
 await retry(async()=>((await metrics()).pitch-tilt)>6);
 await c('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true,screenOrientation:{type:'landscapePrimary',angle:90}});
 await wait(240);const landscape=await metrics();assert.equal(landscape.w,844);assert.equal(landscape.h,390);assert.ok(landscape.gl);
 await shot('play-landscape');
 console.log('PASS: desktop Edge/WebGL, keyboard, touch target and kill, automatic seal, result, encyclopedia, save/reload, pause/resume, portrait/landscape, simulated motion permission, manifest and offline start.');
 assert.deepEqual(errors,[]);
}finally{
  if(ws?.readyState===WebSocket.OPEN){
    ws.send(JSON.stringify({id:1000000,method:'Browser.close'}));
    await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),wait(2300)]);
  }
  ws?.close();
  chrome.kill();
  server.kill();
  for(const child of [chrome,server]){
    child.stdout.destroy();
    child.stderr.destroy();
    child.unref();
  }
  if(path.dirname(profile)===path.resolve(os.tmpdir())&&path.basename(profile).startsWith('starward-test-')){
    try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:180});}
    catch(error){console.warn('Browser test profile cleanup:',error.message);}
  }
}
