import { activity, workWords, dd365Lessons } from '../lib/i18n.ts'
import { browserShelf, keepWork } from '../lib/kept-work.ts'
import { entryLocale } from './room/boundary.mjs'
import { download } from './room/records.mjs'
import { text, readStep } from './room/model.mjs'
import { notebook, limit } from './work.mjs'
import * as profile from './profile.mjs'
const { initial, valid, render, reading, change } = profile
const preview = Reflect.get(profile, 'preview')

// The subject owns the activity. The desk owns the assignment, responses and projection.
export function start() {
  const app = document.querySelector('#app')
  const head = app.querySelector('header')
  const surface = app.querySelector('#activity')
  const news = app.querySelector('#news')
  const stage = app.closest('[data-dd365-work]')
  const source = dd365Lessons.main
  const codes = activity.tasks.map(t=>t.code)
  const assigned = readStep(location.search)>=0
  let code = codes.includes(location.hash.slice(1)) ? location.hash.slice(1) : source.code
  let language = entryLocale==='en'?'en':'zh-HK'
  const project = notebook({key:source.id,codes,initial,valid})
  // Only the work, and only once the user has asked for it. A response to the teacher is never kept.
  const kept = keepWork(browserShelf(source.slug,stage.dataset.place), state=>{
    status()
    if(['failed','elsewhere','unreadable'].includes(state))announce(state)
  })
  const chooser=document.createElement('input')
  chooser.type='file'
  chooser.hidden=true
  // Safari may suffix a downloaded file with a duplicate number. Check the bytes and schema instead.
  app.append(chooser)
  const label = key => workWords[key][language]
  const w = key => text(label(key))
  const words = () => ({w, label, task:source.choices[code], lang:language, i:codes.indexOf(code)})
  const raw = () => reading(project.get(code), words())
  const announce = key => { news.textContent=label(key) }
  function status(confirm=null) {
    const dirty=project.dirty() && kept.state()!=='kept'
    window.dispatchEvent(new CustomEvent('dd365:project',{
      cancelable:true, detail:{channel:'project',dirty,confirm},
    }))
    note()
    for(const [op,can] of [['undo',project.canUndo()],['redo',project.canRedo()]])
      head.querySelector('[data-w="'+op+'"]').disabled=!can
  }
  /** What becomes of the work, below it. Its buttons stay, so that the focus does. */
  function note() {
    const state=kept.state(), part=name=>surface.querySelector('[data-note="'+name+'"]')
    part('text').textContent=label(state==='off'?'local':state)
    part('draft').hidden=!project.dirty() || state==='kept' || state==='saving'
    part('keep').hidden=state!=='off'
    part('forget').hidden=state==='off'
  }
  function changed() {
    kept.change(project.text())
    status()
  }
  function controls() {
    for(const name of ['undo','redo','save','open','reset','guide']) {
      const b=document.createElement('button')
      b.type='button'
      b.dataset.w=name
      b.textContent=label(name==='guide'?'help':name)
      head.append(b)
    }
  }
  controls()
  function draw(focus='') {
    const data=project.get(code), q=source.choices[code]
    app.dataset.exercise=code
    app.style.setProperty('--tone',activity.accent)
    stage.lang=language
    const view = render(data,words())
    const switcher=assigned?'':`<div class="tasks" role="group" aria-label="${w('intro')}">${codes.map((v,i)=>
      `<button type="button" data-code="${v}" aria-pressed="${v===code}">${i+1}　${text(source.choices[v].topic[language])}</button>`).join('')}</div>`
    surface.innerHTML=`<div class="stage-top"><div><span class="eyebrow">${text(activity.subject[language])}　 /　 ${code}</span>
      <h1>${text(q.ask[language])}</h1></div>${switcher}</div>
      <div class="bench"><div class="scene" data-scene>${view.scene}</div>
      <section class="panel"><h2>${text(q.topic[language])}</h2>
      <p class="prompt">${text(q.doIt[language])}</p><div class="tools">${view.tools}</div>
      <div class="reading" aria-live="polite">${text(raw())}</div>
      <div class="activities"><button class="main-act" type="button" data-action="evidence" ${raw()?'':'disabled'}>${w('evidence')}　↗</button>
      <button type="button" data-action="reset">${w('reset')}</button></div></section></div>
      <div class="note"><span data-note="text"></span><div class="activities"><button type="button" data-action="save" data-note="draft">●　${w('draft')}　·　${w('save')}</button>
      <button type="button" data-action="keep" data-note="keep">${w('keep')}</button><button type="button" data-action="forget" data-note="forget">${w('forget')}</button></div></div>`
    note()
    if(focus) [...surface.querySelectorAll('button')].find(b=>b.dataset.action===focus||b.dataset.code===focus)?.focus({preventScroll:true})
  }
  function select(next) {
    if(assigned || !codes.includes(next))return
    code=next
    history.replaceState(null,'','#'+code)
    draw(code)
  }
  function save() {
    const receipt = project.request()
    download(source.slug+'.dd365',receipt.text,'application/octet-stream')
    status(()=>{
      if (!receipt.confirm()) return false
      status()
      announce('saved')
      return true
    })
  }
  let ticket=0, picked=0
  chooser.addEventListener('change',async()=>{
    const file=chooser.files?.[0], rev=picked, token=++ticket
    chooser.value=''
    if(!file)return
    try {
      if(file.size>limit)throw Error('Too large')
      const content=await file.text()
      if(token!==ticket || rev!==project.revision())return alert(label('changes'))
      project.read(content)
      if(project.dirty()&&!confirm(label('replace')))return
      if(!project.open(content,rev))return alert(label('changes'))
      draw()
      changed()
      announce('restored')
    }catch{alert(label('invalid'))}
  })
  app.addEventListener('click',event=>{
    // The desk is in a separate shadow tree. Only handle controls in this activity.
    const b=event.target.closest('button')
    if(!b||b.disabled)return
    if(b.dataset.code)return select(b.dataset.code)
    const action=b.dataset.action||b.dataset.w
    if(!action)return
    if(action==='save')return save()
    if(action==='keep'){if(confirm(label('keepAsk')))kept.turnOn(project.text());return}
    if(action==='forget'){if(confirm(label('forgetAsk')))kept.turnOff();return}
    if(action==='play' && preview)return preview(surface,b,words())
    if(action==='open'){ticket++;picked=project.revision();chooser.click();return}
    if(action==='guide')return alert(activity.limit[language]+'\n\n'+label('fileHint'))
    if(action==='evidence'){
      window.dispatchEvent(new CustomEvent('dd365:add-evidence',{detail:{code,text:raw()}}))
      return
    }
    if(action==='reset' && JSON.stringify(project.get(code))!==JSON.stringify(initial(codes.indexOf(code))) && !confirm(label('clearTask')))return
    if(action==='undo'||action==='redo'){
      const restored=project[action]()
      if(restored && code!==restored && !assigned){code=restored;history.replaceState(null,'','#'+code)}
    } else {
      const next=action==='reset'?initial(codes.indexOf(code)):change(project.get(code),action,words())
      if(!project.set(code,next))return
    }
    draw(action)
    changed()
  })
  window.addEventListener('hashchange',()=>{if(!assigned)select(location.hash.slice(1))})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)kept.writeNow()})
  draw()
  status()
  kept.open(text=>{
    if(!project.open(text,0,false))return false
    draw()
    announce('restored')
    return true
  })
  return {
    head:'#app > header',nav:[],undo:'undo',redo:'redo',save:'save',open:'open',guide:'guide',reset:'reset',
    currentCode:()=>code,reading:raw,
    language(next) {
      language=next
      for(const b of head.querySelectorAll('[data-w]'))b.textContent=label(b.dataset.w==='guide'?'help':b.dataset.w)
      draw()
    },
  }
}
