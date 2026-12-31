// This file is shared by all activity types. It never touches storage, the URL or a user identity.
export const limit = 64 * 1024
export const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(k=>Object.hasOwn(value,k))
export const integer = (v,lo,hi) => Number.isSafeInteger(v) && v>=lo && v<=hi

export function notebook({key, codes, initial, valid}) {
  const fresh = () => Object.fromEntries(codes.map((code,i)=>[code,initial(i)]))
  const check = data => exact(data,codes) && codes.every((code,i)=>valid(data[code],i))
  let state = fresh()
  if (!check(state)) throw Error('Invalid initial activity')
  const encode = data => JSON.stringify({format:'DD365-Work', version:1, key, data})
  let baseline = encode(state), revision=0, pending=null
  const undo=[], redo=[]
  const dirty = () => encode(state)!==baseline
  function changed() { revision++; pending=null }
  function set(code, value) {
    const next={...state,[code]:structuredClone(value)}
    if (!check(next) || encode(next).length>limit || encode(next)===encode(state)) return false
    undo.push({code,state})
    if (undo.length>60) undo.shift()
    redo.length=0
    state=next
    changed()
    return true
  }
  function move(from,to) {
    const last=from.pop()
    if (!last) return
    to.push({code:last.code,state})
    state=last.state
    changed()
    return last.code
  }
  function request() {
    const receipt = { revision }
    pending=receipt
    return { text:encode(state), confirm() {
      if (pending!==receipt || receipt.revision!==revision) return false
      baseline=encode(state)
      pending=null
      return true
    }}
  }
  function read(input) {
    if (typeof input!=='string'||input.length>limit) throw Error('Invalid size')
    const parsed=JSON.parse(input)
    if (!exact(parsed,['format','version','key','data']) || parsed.format!=='DD365-Work' ||
        parsed.version!==1 || parsed.key!==key || !check(parsed.data)) throw Error('Invalid file')
    return parsed.data
  }
  // Work that comes from this browser and not from a file still has no file, so it stays unsaved.
  function open(text, expectedRevision, isFile=true) {
    if (expectedRevision!==revision) return false
    const loaded=read(text)
    undo.length=redo.length=0
    state=loaded
    if (isFile) baseline=encode(state)
    changed()
    return true
  }
  return {
    get:code=>structuredClone(state[code]), set, dirty, read, request, open,
    text:()=>encode(state), revision:()=>revision, undo:()=>move(undo,redo), redo:()=>move(redo,undo),
    canUndo:()=>undo.length>0, canRedo:()=>redo.length>0,
  }
}
