/** Word takes no more steps from a style to the one from which it is made, to that from which this one is made, and so on. */
const MOST_STEPS = 11

/** What a style says of hidden text: nothing, when `hides` is not there, and then it is as the style from which it is made. */
export type HidingStyle<Name> = { base?: Name; hides?: boolean }

/** Whether the style of this name hides its text. Undefined when it says nothing of it, and nor does any from which it is made. */
export function hidesText<Name>(styles: Map<Name, HidingStyle<Name>>, name: Name | undefined): boolean | undefined {
  for (let n = 0; name !== undefined && n < MOST_STEPS; n++) {
    const style: HidingStyle<Name> | undefined = styles.get(name)
    if (style?.hides !== undefined) return style.hides
    name = style?.base
  }
  return undefined
}
