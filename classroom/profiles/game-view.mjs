import {integer} from './work.mjs'
import {sprout,group} from './drawing.mjs'
export const maps=[
  {seeds:[2,10],rocks:[5,7,12]},
  {seeds:[8,3],rocks:[1,5,14]},
]
export const initial=()=>[0]
const count=(p,i)=>maps[i].seeds.filter(n=>p.includes(n)).length
const adjacent=(a,b)=>Math.abs(a%4-b%4)+Math.abs(Math.floor(a/4)-Math.floor(b/4))===1
export const legal=(p,n,i)=>integer(n,0,15)&&p.at(-1)!==15&&!p.includes(n)&&!maps[i].rocks.includes(n)&&
  (n!==15||count(p,i)===2)&&adjacent(p.at(-1),n)
export const valid=(p,i)=>Array.isArray(p)&&p.length>0&&p.length<=16&&p[0]===0&&
  p.every((n,k)=>k===0||legal(p.slice(0,k),n,i))
export function change(path,action,{i}){
 if(action==='back'&&path.length>1)return path.slice(0,-1)
 if(/^go-\d{1,2}$/.test(action)){
   const n=Number(action.slice(3))
   if(legal(path,n,i))return [...path,n]
 }
 return path
}
const cell=n=>'ABCD'[n%4]+(1+Math.floor(n/4))
export const reading=(p,{label,i})=>label('water')+' '+count(p,i)+'/2 · '+label('step')+' '+(p.length-1)+' · '+p.map(cell).join(' → ')
export function render(p,{i,w}){
 const map=maps[i],done=p.at(-1)===15
 const preferred=Array.from({length:16},(_,n)=>n).filter(n=>legal(p,n,i))
 const headline=done?w('done'):preferred.length?w('tip'):w('stuck')
 const cells=Array.from({length:16},(_,n)=>{
   const kind=map.rocks.includes(n)?'rocks':map.seeds.includes(n)?'seedling':n===15?'well':n===0?'start':'floor'
   const visited=p.includes(n),active=preferred.includes(n),current=p.at(-1)===n
   const obj=kind==='rocks'?'<path fill="#547381" d="M4 39L9 23L25 11L48 23L55 40Z"/><path fill="#a0b8c0" d="M9 23L25 11L33 22L21 40Z"/>':
     kind==='seedling'?group(30,45,sprout(1.38,visited)):
     kind==='well'?'<ellipse cx="30" cy="30" rx="22" ry="17" fill="#87d8fb" stroke="#4086a1" stroke-width="7"/><path d="M16 30q6 -5 13 0t14 0" stroke="white" fill="none" stroke-width="3"/>':''
   const dot=current?'<path d="M31 7Q-1 46 31 50Q63 46 31 7" stroke="#fff" stroke-width="3" fill="#1176d6"/><path d="M23 34Q23 28 27 26" stroke="#fff" stroke-width="4" stroke-linecap="round"/>':''
   const mark=visited?`<b>${p.indexOf(n)}</b>`:''
   const name=cell(n)+' '+w(kind)+(current?' '+w('here'):'')
   return `<button type="button" data-action="go-${n}" aria-label="${name}" class="tile ${kind} ${visited?'used':''}" ${active?'':'disabled'}>
     <small>${cell(n)}</small><svg viewBox="0 0 60 60" aria-hidden="true">${obj+dot}</svg>${mark}</button>`
 }).join('')
 return {
   scene:`<div class="route" role="group" aria-label="${w('garden')}">${cells}</div>`,
   tools:`<strong class="outcome" role="status">${headline}</strong><small>${w('rules')}</small>
    <button data-action="back" ${p.length<2?'disabled':''}>↶　${w('back')}</button>`,
 }
}
