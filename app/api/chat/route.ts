import { streamChat } from '@/lib/ai'
import { aiRoute } from '@/lib/ai-route'

const PROMPT_MAX_CHARS = 4000
/** Enough for a long answer to a question, in Chinese too. A user who presses Stop still pays for the whole answer, so not more. */
const ANSWER_MAX_TOKENS = 1000

/** POST { prompt } → the AI's answer as plain text, streamed as it is written. */
export const POST = aiRoute({
  read: ({ prompt }) => {
    const text = typeof prompt === 'string' ? prompt.trim() : ''
    return text && text.length <= PROMPT_MAX_CHARS ? text : null
  },
  answer: (prompt, user, signal) =>
    streamChat(
      user,
      [
        { role: 'system', content: 'Answer clearly and briefly, in the language of the question.' },
        { role: 'user', content: prompt },
      ],
      { maxTokens: ANSWER_MAX_TOKENS, signal },
    ),
})
