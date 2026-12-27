import { integer, exact } from './work.mjs'
import { tile, sprout, group, sky } from './drawing.mjs'
const half = i=>[8,10][i]
export const initial = i=>({width:3+i,kept:2+i})
export const valid = (v,i)=>exact(v,['width','kept']) && [v.width,v.kept].every(n=>integer(n,1,half(i)-1))
export const area = (w,i)=>w*(half(i)-w)
export function change(s,action,{i}){
 if(action==='hold') s.kept=s.width
 if(action==='plus') s.width=Math.min(half(i)-1,s.width+1)
 if(action==='minus') s.width=Math.max(1,s.width-1)
 return s
}
const size=(width,i)=>width+' × '+(half(i)-width)+' = '+area(width,i)+' m²'
export function reading({width,kept},{label,i}){
 return label('fence')+' '+(half(i)*2)+' m　·　'+size(kept,i)+' / '+size(width,i)+'　·　'+label('delta')+' '+Math.abs(area(width,i)-area(kept,i))+' m²'
}
function plot(w,i){
 const l=half(i)-w
 const land=[]
 const xy=(x,y)=>[(x-y-(l-w)/2)*22,(x+y-(l+w-2)/2)*11]
 const post=`<path d="M-2 1V-16L0 -20L3 -16V1Z" fill="#94522f"/><path d="M0 1V-20L3 -16V1Z" fill="#f6d199"/>`
 function side(x,y,slope,n) {
   let str=`<path d="M${x} ${y-9}l${22*slope*n} ${11*n}" stroke="#efc380" stroke-width="5" stroke-linecap="round"/>`
   for(let k=0;k<=n;k++)str+=group(x+slope*k*22,y+k*11,post)
   return str
 }
 const start=xy(0,0)
 land.push(side(start[0],start[1]-11,1,l)+side(start[0],start[1]-11,-1,w))
 for(let k=0;k<l+w-1;k++)for(let y=0;y<w;y++){
    const x=k-y
    if(x<0||x>=l)continue
    const [a,b]=xy(x,y)
    land.push(tile(a,b,(x+y)%2?'#dc9c58':'#c78547')+group(a,b,sprout(.72)))
 }
 land.push(side(start[0]-w*22,start[1]-11+w*11,1,l)+side(start[0]+l*22,start[1]-11+l*11,-1,w))
 return land.join('')
}
export function render({width,kept},ctx){
  const {i,w}=ctx
  const two=[kept,width].map((n,j)=>group(152+j*294,230,`<ellipse cx="0" cy="25" rx="127" ry="56" fill="#578645" opacity=".27"/>
    <g transform="scale(1.15)">${plot(n,i)}</g>
    <rect x="-108" y="94" width="216" height="48" rx="24" fill="${j?'#0b594c':'#fffefa'}"/>
    <text class="count" y="125" fill="${j?'#fff':'#0b594c'}">${size(n,i)}</text>
    <text class="count" y="-146" fill="#173b42">${w(j?'now':'first')}</text>`)).join('')
  const controls=`<div class="adjust"><button data-action="minus" aria-label="${w('narrow')}" ${width===1?'disabled':''}>−</button>
    <b>${w('width')}　${width} m</b><button data-action="plus" aria-label="${w('wider')}" ${width===half(i)-1?'disabled':''}>＋</button></div>
    <button class="accent" data-action="hold" ${width===kept?'disabled':''}>${w('hold')}　←</button>`
  return {scene:sky(two,w('model')),tools:controls}
}
