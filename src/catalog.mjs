import {starRows} from '../data/stars.mjs';
import {figures} from '../data/constellations.mjs';
import {equatorialOfDate, starLight, transform} from './astronomy.mjs';

export const stars=starRows.map(([id,ra,dec,mag,bv,iau,name,lines,exception])=>({
  id,ra,dec,mag,bv,iau,name:name||'HIP '+id,lines,exception:Boolean(exception),...starLight(mag,bv)
}));
export const starById=new Map(stars.map(s=>[s.id,s]));
export const constellations=figures;

export class Sky {
  constructor(ms) {
    this.mean=stars.map(s=>equatorialOfDate(s.ra,s.dec,ms));
    this.indices=new Map(stars.map((s,i)=>[s.id,i]));
    this.setTime(ms);
  }
  setTime(ms) {
    this.ms=ms;
    this.toHorizontal=transform(ms);
    this.positions=this.mean.map(this.toHorizontal);
  }
  get(id) { return this.positions[this.indices.get(id)]; }
  at(ms,ids) {
    const toHorizontal=transform(ms);
    return ids.map(id=>toHorizontal(this.mean[this.indices.get(id)]));
  }
}
