import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { activity, dd365Lessons } from '@/lib/i18n'
import { manifest } from '@/lib/config'
import { selectView } from '@/lib/lesson'
import slot from '../lesson/release.json'

vi.mock('server-only',()=>({}))
const { getUser }=vi.hoisted(()=>({getUser:vi.fn()}))
vi.mock('@/lib/user',()=>({getUser}))
import Home from '@/app/page'
import { Notice } from '@/components/Shell'

const load=(name:string)=>import('../lesson/'+name+'.mjs')
const a=dd365Lessons.main
describe('classroom contract',()=>{
  it('enforces the guard on the page itself',async()=>{
    getUser.mockResolvedValue(null)
    expect((await Home({searchParams:Promise.resolve({})})).type).toBe(Notice)
    getUser.mockResolvedValue({locale:'en',token:'test-only'})
    const open=await Home({searchParams:Promise.resolve({view:'unknown'})})
    expect(open.props.lesson).toBe('main')
    expect(JSON.stringify(open.props)).not.toContain('test-only')
    expect(selectView('unknown').key).toBe('main')
    expect(slot.key).toBe(manifest.slug)
    expect(slot.slug).toBe(manifest.slug)
    expect(slot.day === null || (/^\d{3}$/.test(slot.day) && Number(slot.day)>0 && Number(slot.day)<=365)).toBe(true)
  })
  it('provides bounded bilingual tasks, teacher notes and a file round trip for every prompt',async()=>{
    const { card, readCard, classTask, lessonAt, prepTime, readStep, pressUrl, mins }=await load('room/model')
    const { teacherNotes }=await load('room/records')
    const { dd365Texts }=await import('@/lib/i18n')
    expect(a.code).toBe(slot.preset)
    expect(Object.keys(a.choices)).toHaveLength(activity.tasks.length)
    expect(activity.tasks.length).toBeGreaterThanOrEqual(2)
    expect(lessonAt(a,'toString')).toBe(a)
    expect(prepTime('?prepare=10&prepare=20')).toBe(0)
    expect(readStep('?ddstep=1&ddstep=2')).toBe(-1)
    for(const task of activity.tasks){
      expect(task.code).toMatch(/^[A-Za-z0-9]{1,25}$/)
      const item=lessonAt(a,task.code)
      for(const lang of ['zh-HK','en'] as const){
        for (const word of [item.topic,item.ask,item.doIt,item.explain,item.expect,...item.coach])
          expect(word[lang].trim().length).toBeGreaterThan(0)
        for(const duration of [5,10,20]){
          expect(teacherNotes(item,dd365Texts[lang],lang,duration)).toHaveLength(3)
          expect(mins(duration).reduce((sum:number,n:number)=>sum+n)).toBe(duration)
        }
      }
      for(const i of [0,1,2]){
        const q=classTask(item,i), answers=['one observation','','']
        const copy=card(item,answers,q)
        expect(readCard({...item,day:'365'},copy,{withActivity:true})).toEqual({answers,activity:q})
        expect(()=>readCard({...item,id:'wrong-'+item.id},copy)).toThrow()
        expect(()=>readCard(item,copy.replace('"code":"'+task.code+'"','"code":"wrong"'))).toThrow()
        const link=pressUrl('https://school.example/other?name=private#secret','/'+item.slug,item,i)
        expect(link).toBe('https://school.example/'+item.slug+'?ddstep='+(i+1)+'#'+task.code)
        expect(pressUrl('http://localhost:3651/', '',item,i)).toBe('')
      }
    }
  })
  it('keeps answers bound to the assigned step and keeps canceled saves dirty',async()=>{
    const {responseBook}=await load('room/returns')
    const {classTask}=await load('room/model')
    const book=responseBook(), original=book.select(a,classTask(a,0))
    book.edit(original,0,'my idea')
    const pending=book.request(original)
    expect(book.dirty()).toBe(true)
    expect(book.select(a,classTask(a,1)).answers).toEqual(['','',''])
    book.edit(original,0,'changed')
    expect(book.confirm(original,pending)).toBe(false)
    expect(book.dirty()).toBe(true)
    expect(book.confirm(original,book.request(original))).toBe(true)
    expect(book.dirty()).toBe(false)
  })
  it('keeps editable work separate, rejects wrong files and invalidates older receipts',async()=>{
    const {notebook}=await load('work')
    const {initial,valid}=await load('profile')
    const codes=Object.keys(a.choices)
    const work=notebook({key:slot.key, codes, initial, valid})
    const fresh=work.request()
    const kept=work.get(codes[0])
    expect(work.set(codes[0],{untrusted:'payload'})).toBe(false)
    expect(()=>work.read(fresh.text.replace('DD365-Work','DD365-Response'))).toThrow()
    expect(()=>work.read(fresh.text.replace(slot.key,slot.key+'-other'))).toThrow()
    expect(()=>work.read('x'.repeat(70000))).toThrow()
    expect(work.open(fresh.text,12345)).toBe(false)
    expect(work.get(codes[0])).toEqual(kept)
    const journal=notebook({key:'example',codes:['A'],initial:()=>0,valid:(n:number)=>Number.isInteger(n)})
    journal.set('A',1)
    const a1=journal.request(),a2=journal.request()
    expect(a1.confirm()).toBe(false)
    expect(journal.dirty()).toBe(true)
    journal.set('A',2)
    expect(a2.confirm()).toBe(false)
    journal.undo()
    expect(journal.get('A')).toBe(1)
    journal.redo()
    expect(journal.get('A')).toBe(2)
    expect(journal.request().confirm()).toBe(true)
    expect(journal.dirty()).toBe(false)
    expect(journal.open(a1.text,journal.revision())).toBe(true)
    expect(journal.get('A')).toBe(1)
    expect(journal.canUndo()).toBe(false)
  })
  it('keeps classroom work off shared browser storage and server routes',()=>{
    const js=readFileSync('public/work/main.js','utf8')
    expect(js).not.toMatch(/\b(localStorage|indexedDB|sessionStorage|sendBeacon)\b|document\.cookie|navigator\.serviceWorker|x-365-identity/)
    expect(js).toContain('dd365:project')
    expect(js).toContain('dd365:add-evidence')
  })
})
