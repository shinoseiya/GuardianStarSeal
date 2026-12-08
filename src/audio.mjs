const cues={
  warning:[[330,.22],[392,.22,.12]],
  spawn:[[123,.34],[84,.35,.15]],
  shot:[[763,.13,0,'triangle',131]],
  hit:[[258,.08,0,'triangle',61]],
  kill:[[279,.16],[443,.23,.05]],
  damage:[[99,.37,0,'triangle',43]],
  event:[[294,.25],[392,.30,.13],[494,.38,.26]],
  bossWarning:[[73,.76,0,'triangle',42],[116,.65,.56,'sine',65]],
  bossSpawn:[[63,1.04,0,'triangle',31],[100,.88,.10,'triangle',51]],
  seal:[[392,.48],[523,.53,.12],[659,.61,.28],[784,.77,.49]],
  blessing:[[880,.64,.46],[1047,.53,.70]],
  win:[[392,.52],[494,.62,.21],[587,.66,.39],[784,.77,.62]],
  loss:[[392,.55],[329,.55,.20],[247,.75,.41]],
  complete:[[392,.55],[494,.58,.16],[587,.58,.33],[784,.67,.50],[987,1,.70]]
};
export class Audio {
  constructor(){this.level=.55;this.enabled=true;this.next=0;}
  async unlock(){
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return;
    if(!this.ctx){
      this.ctx=new Context();
      this.master=this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.set(this.enabled,this.level);
    }
    try{await this.ctx.resume();}catch{}
  }
  set(enabled,level){
    this.enabled=enabled;this.level=level;
    if(this.ctx)this.master.gain.setTargetAtTime(enabled?level:0,this.ctx.currentTime,.08);
  }
  tone([hz,length,delay=0,shape='sine',end=hz],gain=.09){
    if(!this.ctx||this.ctx.state!=='running')return;
    const t=this.ctx.currentTime+delay,o=this.ctx.createOscillator(),v=this.ctx.createGain();
    o.type=shape;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(end,t+length);
    v.gain.setValueAtTime(.001,t);v.gain.exponentialRampToValueAtTime(gain,t+Math.min(.04,length*.35));
    v.gain.exponentialRampToValueAtTime(.0001,t+length);
    o.connect(v);v.connect(this.master);o.start(t);o.stop(t+length+.02);
  }
  cue(type){for(const note of cues[type]||[])this.tone(note,type==='shot'||type==='hit'?.052:.10);}
  ambience(g) {
    if(!this.ctx||this.ctx.state!=='running'||this.ctx.currentTime<this.next)return;
    const tense=g.bossRate!==null&&!g.bossDefeated||g.event;
    this.next=this.ctx.currentTime+(tense?1.85:3.85);
    const root=tense?98:110;
    this.tone([root,tense?2.15:4.4],.075);
    this.tone([root*1.5,tense?2.4:4.8,.16],.042);
    this.tone([root*(tense?2.66:3),1.8,.44],.017);
    this.tone([2870, .15,1.4,'sine',3130],.013);
    this.tone([3040, .11,1.6,'sine',2880],.010);
  }
}
