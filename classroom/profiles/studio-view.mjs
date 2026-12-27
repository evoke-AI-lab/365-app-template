import {exact,integer} from './work.mjs'
import {sky,group,sprout} from './drawing.mjs'
export const initial=i=>({frames:i?[0,1,0]:[2,1,0],selected:i?2:1,delay:0})
export const valid=s=>exact(s,['frames','selected','delay'])&&Array.isArray(s.frames)&&s.frames.length===3&&
  s.frames.every(v=>integer(v,0,2))&&integer(s.selected,0,2)&&integer(s.delay,0,2)
export function change(s,action){
  if(/^frame-[012]$/.test(action)) s.selected=Number(action.at(-1))
  if(action==='up')s.frames[s.selected]=Math.min(2,s.frames[s.selected]+1)
  if(action==='down')s.frames[s.selected]=Math.max(0,s.frames[s.selected]-1)
  if(/^delay-[012]$/.test(action))s.delay=Number(action.at(-1))
  return s
}
const height=['low','medium','high'],pauses=['none','half','long']
export const reading=(s,{label})=>s.frames.map(v=>label(height[v])).join(' → ')+' · '+label('pause')+' '+label(pauses[s.delay])
export function timeline(s) {
 const points=s.frames.map((v,k)=>[92+208*k,318-v*102])
 const wait=s.delay/2,total=3+wait
 const times=[0,1.5/total,...(wait?[(1.5+wait)/total]:[]),1]
 return {points,values:[points[0],points[1],...(wait?[points[1]]:[]),points[2]],times,total}
}
const seed=`<path d="M-5 1Q-59 3 -56 -39Q-15 -37 -5 1" fill="#f9bf41" stroke="#813f2e" stroke-width="2"/>
 <path d="M-4 1Q26 -54 51 -37Q32 2 -4 1" fill="#fff6cf" stroke="#813f2e" stroke-width="2"/>
 <path d="M-49 -33L-4 1L43 -33" fill="none" stroke="#ae622b" stroke-width="2"/>
 <path d="M-4 -4Q14 -1 0 22Q-23 12 -4 -4" fill="#9c492a"/><circle cx="-5" cy="4" r="3" fill="#ffe1ad"/>`
const anim=(t)=>`<g data-flight visibility="hidden"><animateTransform attributeName="transform" type="translate" begin="indefinite" dur="${t.total}s" values="${t.values.map(p=>p.join(' ')).join(';')}" keyTimes="${t.times.join(';')}" fill="freeze"/>${seed}</g>`
export function render(s,{w}){
 const t=timeline(s)
 const plants=Array.from({length:13},(_,i)=>group(10+i*48,389-9*(i%3),sprout(i%2?1.25:1.8,i%3===0))).join('')
 const frames=t.points.map(([x,y],j)=>group(x,y,`<circle r="59" fill="#fff" opacity=".68" stroke="${j===s.selected?'#523091':'transparent'}" stroke-width="5"/>${group(0,5,seed,.82)}
 <text class="count" fill="#372558" y="-71">${j+1}</text>`)).join('')
 const choices=(op,values,current)=>`<div class="segments">${values.map((v,k)=>`<button data-action="${op}-${k}" aria-pressed="${k===current}">${v}</button>`).join('')}</div>`
 return {scene:sky(`${plants}<g data-frames><polyline points="${t.points.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#6f5396" stroke-width="4" stroke-dasharray="8 7"/>${frames}</g>${anim(t)}`,w('picture')),
 tools:`<div class="mini">${w('frames')}</div>${choices('frame',[1,2,3],s.selected)}
 <div class="segments"><button data-action="down" ${!s.frames[s.selected]?'disabled':''}>↓　${w('drop')}</button>
 <button data-action="up" ${s.frames[s.selected]===2?'disabled':''}>↑　${w('lift')}</button></div>
 <div class="mini">${w('pause')}</div>${choices('delay',pauses.map(w),s.delay)}
 <button class="accent" data-action="play" aria-pressed="false">▶　${w('play')}</button>`}
}
// Playback is a transient preview. Never add it to the saved history.
export function preview(root,button,{label}){
 const flights=root.querySelector('[data-flight]'),frames=root.querySelector('[data-frames]')
 const motion=flights.querySelector('animateTransform')
 function stop(){
    flights.setAttribute('visibility','hidden')
    frames.removeAttribute('visibility')
    button.textContent='▶　'+label('play')
    button.setAttribute('aria-pressed','false')
    motion.removeEventListener('endEvent',stop)
 }
 if(button.getAttribute('aria-pressed')==='true'){motion.endElement();stop();return}
 flights.removeAttribute('visibility')
 frames.setAttribute('visibility','hidden')
 button.textContent='■　'+label('stop')
 button.setAttribute('aria-pressed','true')
 // WebKit dispatches the SVG endEvent even where the onend property is ignored.
 motion.addEventListener('endEvent',stop,{once:true})
 const scene=root.querySelector('[data-scene]')
 if(scene?.getBoundingClientRect && scene.getBoundingClientRect().y<90)
   scene.scrollIntoView({block:'center',behavior:'instant'})
 motion.beginElement()
}
