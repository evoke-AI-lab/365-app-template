import type { Shelf } from '@/lib/kept-work'
import { storageKey } from '@/lib/storage'

const STORE = 'work'

/**
 * This user's place in this browser. IndexedDB, because localStorage has 5 MB for all the apps of 365 together. The mark lies beside
 * the text, not with it: whether another tab has written is asked before every writing, and the text may have many megabytes. So does
 * `sent`, which an earlier version of this file did not write: then it is not there, and the work is this device's only.
 */
export function browserShelf(place: string): Shelf {
  const MARK = [place, 'mark'], TEXT = [place, 'text'], SENT = [place, 'sent']
  /** What another app may have put there is no mark and no work. */
  const textIn = ({ result }: IDBRequest<unknown>) => (typeof result === 'string' ? result : null)

  const putSent = (store: IDBObjectStore, sent: string | null | undefined) => (sent === undefined ? store.delete(SENT) : store.put(sent, SENT))

  const open = () => new Promise<IDBDatabase>((done, failed) => {
    const asked = indexedDB.open(storageKey('work'), 1)
    asked.onupgradeneeded = () => asked.result.createObjectStore(STORE)
    asked.onsuccess = () => done(asked.result)
    asked.onerror = () => failed(asked.error)
  })

  /** Runs `work`, and gives its answer once the browser has stored everything. */
  async function inStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> {
    const db = await open()
    try {
      return await new Promise<T>((done, failed) => {
        const turn = db.transaction(STORE, mode)
        const answer = work(turn.objectStore(STORE))
        turn.oncomplete = () => done(answer())
        turn.onabort = () => failed(turn.error)
      })
    } finally {
      db.close()
    }
  }

  return {
    read: () => inStore('readonly', (store) => {
      const mark = store.get(MARK), text = store.get(TEXT), sent = store.get(SENT)
      return () => {
        const [itsMark, itsText] = [textIn(mark), textIn(text)]
        if (itsMark === null || itsText === null) return null
        return { text: itsText, mark: itsMark, sent: sent.result === null ? null : (textIn(sent) ?? undefined) }
      }
    }),
    replace: (over, kept) => inStore('readwrite', (store) => {
      const mark = store.get(MARK), isOurs = () => textIn(mark) === over
      mark.onsuccess = () => {
        if (!isOurs()) return
        store.put(kept.text, TEXT)
        store.put(kept.mark, MARK)
        putSent(store, kept.sent)
      }
      return isOurs
    }),
    clear: () => inStore('readwrite', (store) => {
      for (const key of [MARK, TEXT, SENT]) store.delete(key)
      return () => {}
    }),
    noteSent: (mark, sent) => inStore('readwrite', (store) => {
      const its = store.get(MARK)
      its.onsuccess = () => { if (textIn(its) === mark) putSent(store, sent) }
      return () => {}
    }),
  }
}
