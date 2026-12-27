import {exact,integer} from './work.mjs'
import {sky,sprout,group} from './drawing.mjs'
export const initial=()=>({day:0,values:Array(7).fill(null)})
export const valid=s=>exact(s,['day','values'])&&integer(s.day,0,6)&&
 Array.isArray(s.values)&&s.values.length===7&&s.values.every(v=>v===null||integer(v,0,100))
export function change(s,action){
 const k=s.day,v=s.values[k]??0
 if(/^day-[0-6]$/.test(action))s.day=Number(action.at(-1))
 if(action==='plus')s.values[k]=Math.min(100,v+1)
 if(action==='minus')s.values[k]=Math.max(0,v-1)
 if(action==='zero')s.values[k]=0
 if(action==='clear')s.values[k]=null
 return s
}
export function summary(values) {
 const list=values.filter(v=>v!==null)
 return {count:list.length,difference:list.length>1?list.at(-1)-list[0]:null}
}
export const reading=({values},{label,i})=>{
 const {count,difference}=summary(values)
 if(!count)return ''
 const unit=label(i?'leaves':'height')
 return label('chart')+' ('+unit+')　'+values.map(v=>v??'–').join(' / ')+'　'+label('recorded')+' '+count+'/7'+
   (difference===null?'':'　'+label('difference')+' '+(difference>0?'+':'')+difference)
}
export function render({values,day},{i,w}){
 const max=Math.max(5,...values.filter(v=>v!==null))
 const n=values[day],unit=w(i?'leaves':'height')
 const bars=values.map((v,k)=>{
   const h=v===null?0:v/max*180
   return group(72+76*k,333,`<rect x="-31" y="-256" rx="21" width="62" height="305" fill="white" opacity="${k===day?.78:.38}"/>
     <rect x="-19" y="${-Math.max(3,h)}" rx="3" width="38" height="${Math.max(3,h)}" fill="${v===null?'#8f9da2':k===day?'#b65b1a':'#187666'}"/>
     <text class="count" y="${-h-13}" fill="#123f41">${v??'–'}</text>
     ${v?group(0,-h-45,sprout(1.2)):''}<text class="count" y="34" fill="#164341">${k+1}</text>`)
 }).join('')
 const pick=values.map((v,k)=>`<button type="button" data-action="day-${k}" aria-pressed="${day===k}" aria-label="${w('days')} ${k+1} · ${v===null?w('unknown'):v+' '+unit}">${k+1}</button>`).join('')
 return {
  scene:sky(`<text x="300" y="52" class="count" fill="#194555">${w('chart')} · ${unit}</text>${bars}`,w('chart')),
  tools:`<div class="mini">${w('days')}　${day+1} / 7</div><div class="segments days">${pick}</div>
   <div class="adjust"><button aria-label="${w('minus')}" data-action="minus" ${!n?'disabled':''}>−</button>
   <b>${n===null?w('unknown'):n+' '+unit}</b><button aria-label="${w('plus')}" data-action="plus" ${n===100?'disabled':''}>＋</button></div>
   <div class="segments"><button data-action="zero" ${n===0?'disabled':''}>${w('zero')}</button><button data-action="clear" ${n===null?'disabled':''}>${w('clear')}</button></div>`,
 }
}
