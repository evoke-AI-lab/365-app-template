import { activity, workWords, keptWords, dd365Lessons } from '../lib/i18n.ts'
import { isSafe, keepWork } from '../lib/kept-work.ts'
import { browserShelf } from '../lib/browser-shelf.ts'
import { portalShelf } from '../lib/portal-shelf.ts'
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
  const kept = keepWork(browserShelf(stage.dataset.place), project.text, state=>{
    status()
    if(!isSafe(state)&&state!=='off'&&state!=='saving')announce(keptWords[state][language])
  }, portalShelf(stage.dataset.place))
  const isKept=()=>isSafe(kept.state())
  const chooser=document.createElement('input')
  chooser.type='file'
  chooser.hidden=true
  // Safari may suffix a downloaded file with a duplicate number. Check the bytes and schema instead.
  app.append(chooser)
  const label = key => workWords[key][language]
  const w = key => text(label(key))
  const words = () => ({w, label, task:source.choices[code], lang:language, i:codes.indexOf(code)})
  const raw = () => reading(project.get(code), words())
  const announce = words => { news.textContent=words }
  function status(confirm=null) {
    const dirty=project.dirty() && !isKept()
    window.dispatchEvent(new CustomEvent('dd365:project',{
      cancelable:true, detail:{channel:'project',dirty,confirm},
    }))
    note()
    for(const [op,can] of [['undo',project.canUndo()],['redo',project.canRedo()]])
      head.querySelector('[data-w="'+op+'"]').disabled=!can
  }
  const part = name => surface.querySelector('[data-note="'+name+'"]')
  /**
   * What becomes of the work, below it. The first button stays and changes its words, so that the focus stays too. Who has stopped has a
   * second one, and a choice takes the place of both.
   */
  function note() {
    const state=kept.state(), buttons=state==='two'?[]:kept.buttons()
    part('text').textContent=keptWords[state][language]
    part('draft').hidden=!project.dirty() || isKept() || state==='saving'
    for(const [i,name] of ['keep','second'].entries()) {
      part(name).hidden=!buttons[i]
      part(name).dataset.kept=buttons[i]??''
      part(name).textContent=buttons[i]?keptWords[buttons[i]][language]:''
    }
    for(const name of ['chooseHere','chooseAccount']) {
      part(name).textContent=keptWords[name][language]
      part(name).hidden=state!=='two'
    }
  }
  function changed() {
    kept.change()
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
      ${['keep','second','chooseHere','chooseAccount'].map(name=>
      `<button type="button" data-action="${name}" data-note="${name}"></button>`).join('')}</div></div>`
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
      announce(label('saved'))
      return true
    })
  }
  /** What was pressed may take its button away, and the focus with it. That goes to the first one that is there then. */
  async function pressed(name,work) {
    await work
    const at=document.activeElement
    if(part(name).hidden && (at===part(name)||at===document.body))
      ['keep','chooseHere'].map(part).find(b=>!b.hidden)?.focus({preventScroll:true})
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
      announce(label('restored'))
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
    if(action==='keep'||action==='second'){
      const asked=b.dataset.kept
      if(confirm(keptWords[asked+'Ask'][language]))pressed(action,kept.press(asked))
      return
    }
    if(action==='chooseHere'||action==='chooseAccount')return pressed(action,kept.choose(action==='chooseHere'?'here':'account'))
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
  draw()
  status()
  // Newer work of the account, or what the user has chosen, takes the place of what is on the page. Otherwise only an untouched page gets
  // any. The account may answer late, when the user is on a button already: the focus stays there.
  kept.open((text,instead)=>{
    if(!project.open(text,instead?project.revision():0,false))return false
    const at=surface.querySelector(':focus')
    draw(at?.dataset.action||at?.dataset.code)
    announce(label('restored'))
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
