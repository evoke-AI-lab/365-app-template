// Keep the two wordings together while authoring. The generated app gets just its own profile in lib/i18n.ts.
export const pair = (zh, en) => ({ 'zh-HK':zh, en })
export const words = copy => Object.fromEntries(Object.entries(copy).map(([key,value])=>[key,pair(...value)]))
export function task(code, topic, prompts, coach, expect, times) {
  const [ask, doIt, explain] = prompts.map(p => pair(...p))
  return {
    code, topic:pair(...topic), ask, doIt, explain, coach:coach.map(p=>pair(...p)), expect:pair(...expect),
    timing:words({5:times[0],10:times[1],20:times[2],probe:times[3],exit:times[4]}),
  }
}
