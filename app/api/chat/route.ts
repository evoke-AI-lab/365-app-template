import { streamChat } from '@/lib/ai'
import { aiRoute, withFiles } from '@/lib/ai-route'

const PROMPT_MAX_CHARS = 4000
/** Enough for a long answer to a question, in Chinese too. A user who presses Stop still pays for the whole answer, so not more. */
const ANSWER_MAX_TOKENS = 1000
/** About files there is more to say: a table of thirty answer sheets, for example. */
const FILES_ANSWER_MAX_TOKENS = 3000

/** POST { prompt } → the AI's answer as plain text, streamed as it is written. */
export const POST = aiRoute({
  read: ({ prompt }) => {
    const text = typeof prompt === 'string' ? prompt.trim() : ''
    return text && text.length <= PROMPT_MAX_CHARS ? text : null
  },
  question: (prompt) => prompt,
  answer: (prompt, user, signal, files) =>
    streamChat(
      user,
      [{ role: 'system', content: 'Answer clearly and briefly, in the language of the question.' }, ...withFiles(prompt, files)],
      { maxTokens: files.length > 0 ? FILES_ANSWER_MAX_TOKENS : ANSWER_MAX_TOKENS, signal },
    ),
})
