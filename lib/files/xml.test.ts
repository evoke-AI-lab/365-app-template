import { describe, expect, it } from 'vitest'
import { tokensOf } from './xml'

describe('tokensOf', () => {
  it('gives tags without their prefix, attributes with theirs, and text', () => {
    expect([...tokensOf('<?xml version="1.0"?><!-- <a> --><w:p w:id="1" r:id=\'r > 2\'><w:br/>Hi</w:p>')]).toEqual([
      { kind: 'open', name: 'p', attributes: { 'w:id': '1', 'r:id': 'r > 2' } },
      { kind: 'open', name: 'br', attributes: {} },
      { kind: 'close', name: 'br' },
      { kind: 'text', text: 'Hi', inside: 'p' },
      { kind: 'close', name: 'p' },
    ])
  })

  it('reads what is written in another way: entities, numbers of characters, CDATA', () => {
    const text = [...tokensOf('<t a="&quot;">1 &lt; 2 &amp;&amp; &#20013;&#x6587; &unknown; &constructor; &#x7FFFFF;</t><t><![CDATA[<b>]]></t>')]
    expect(text).toContainEqual({ kind: 'open', name: 't', attributes: { a: '"' } })
    expect(text).toContainEqual({ kind: 'text', text: '1 < 2 && 中文 &unknown; &constructor; &#x7FFFFF;', inside: 't' })
    expect(text).toContainEqual({ kind: 'text', text: '<b>', inside: 't' })
  })

  // The result is the same when each `<` is searched to the end of the file. So only Vitest's limit of 5 seconds holds this.
  it('comes to an end soon with what never ends: a comment, a tag or a text that nothing closes, a hundred thousand times', () => {
    const broken = ['<!--', '<![CDATA[', '<!', '<', '</', '<a b="', '<a ', '<a="1" ', '<a b="<" ', ' b="<"', "<a b='<' ", '<a b="1" c', '</a ', '<a b = ']
    for (const some of broken) expect([...tokensOf(some.repeat(100_000))].length, some).toBeLessThan(200_001)
  })

  it('stops at elements that are put into each other without end', () => {
    expect([...tokensOf('<a>'.repeat(5000) + '</a>'.repeat(5000))]).toHaveLength(10_000)
    expect(() => [...tokensOf('<a>'.repeat(20_000))]).toThrow(expect.objectContaining({ why: 'damaged' }))
  })
})
