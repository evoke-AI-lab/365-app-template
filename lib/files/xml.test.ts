import { describe, expect, it } from 'vitest'
import { tokensOf } from './xml'

describe('tokensOf', () => {
  it('gives tags without their prefix, attributes with theirs, and text', () => {
    expect([...tokensOf('<?xml version="1.0"?><!-- <a> --><w:p w:id="1" r:id=\'r > 2\'><w:br/>Hi</w:p>')]).toEqual([
      { kind: 'open', name: 'p', attributes: { 'w:id': '1', 'r:id': 'r > 2' }, isEmpty: false },
      { kind: 'open', name: 'br', attributes: {}, isEmpty: true },
      { kind: 'text', text: 'Hi' },
      { kind: 'close', name: 'p' },
    ])
  })

  it('reads what is written in another way: entities, numbers of characters, CDATA', () => {
    const text = [...tokensOf('<t a="&quot;">1 &lt; 2 &amp;&amp; &#20013;&#x6587; &unknown; &#x7FFFFF;</t><t><![CDATA[<b>]]></t>')]
    expect(text).toContainEqual({ kind: 'open', name: 't', attributes: { a: '"' }, isEmpty: false })
    expect(text).toContainEqual({ kind: 'text', text: '1 < 2 && 中文 &unknown; &#x7FFFFF;' })
    expect(text).toContainEqual({ kind: 'text', text: '<b>' })
  })
})
