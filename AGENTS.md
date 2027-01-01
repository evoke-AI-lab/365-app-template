# 365 app template

A light Next.js 16 starter for an app that runs under the 365 portal or on its own. It has no database, no login code and
no key. `README.md` has the details, in Chinese and English.

Is this a copy, for your own app? Then describe your app here instead of these lines, and keep the rules below.

Every coding tool reads this one file: `CLAUDE.md` and `.cursor/rules/365-app.mdc` only point to it. Write a rule here, not there.

## Make an app from it

**A classroom activity** with a teacher's desk, tasks to hand out and work to save: `pnpm classroom lab ../garden-lab` makes a
working app in a new folder beside this one (`lab`, `game`, `studio` or `tool`; `classroom/README.md`). It brings these rules
along, so go on in that folder.

**Any other app:**

1. "Use this template" on GitHub, clone your repository, `pnpm install`, `cp .env.example .env.local`, a branch.
2. `365.json`: `slug`, `name`, `tagline`, `description`, `author`, `repoUrl`, `usesAi` ("AI" below), and `guide` ("What
   teachers find" below).
3. Replace the demo: `app/page.tsx`, `app/DemoForm.tsx`, `app/api/chat/`, and the tests beside them.
4. Delete what makes other apps: `classroom/`, `scripts/classroom.mjs`, its test, the `classroom` line in `package.json`, and
   `pnpm remove esbuild @next/env qrcode-generator`, with their line in "Packages". Keep everything else: it is what lets the app
   live under 365.
5. Then delete this list too.

| Where | What it is |
|---|---|
| `365.json` | What the app says about itself. The portal reads it |
| `lib/user.ts` | `getUser()`: who is there |
| `lib/ai.ts` | `streamChat()`, `chatJson()`: the only way to an AI |
| `lib/ai-route.ts`, `lib/use-answer.ts` | `aiRoute()` for the route that asks it, `useAnswer()` for the page that shows the answer |
| `components/AiNotice.tsx` | Why there is no answer |
| `components/FilePicker.tsx`, `lib/files/` | Files and folders for a question to the AI, of any size. The browser reads them ("Files" below) |
| `scripts/pdfjs.mjs` | Puts what reads a PDF into `public/pdfjs/`, before each start and build of an app that uses AI |
| `components/Shell.tsx` | The bar on top (way back, name, credit) and the footer. Every page gets it from `app/layout.tsx` |
| `lib/i18n.ts` | Every text on screen, in both languages |
| `lib/storage.ts` | `storageKey()`: names for browser storage |
| `lib/kept-work.ts`, `lib/browser-shelf.ts`, `lib/portal-shelf.ts`, `lib/place.ts` | A user's work that stays until the next visit, in the browser and in their 365 account ("Work that stays" below) |
| `lib/config.ts`, `lib/identity.ts`, `proxy.ts`, `next.config.ts` | How the app knows the portal and refuses strangers. Leave them as they are |
| `lib/guide.ts` | What `guide` in `365.json` may hold. Only its test uses it |
| `rules.test.ts` | Checks the rules below that a machine can check |

## Commands

| Command | When |
|---|---|
| `pnpm dev` | Development server, http://localhost:3651 |
| `pnpm exec vitest run lib/ai.test.ts` | One test file, while you work |
| `pnpm test` | All tests |
| `pnpm build` | Build to run on its own, with the type check |
| `PORTAL_URL=https://example.invalid pnpm build` | Build for the portal |

There is no linter or formatter: write like the code around you.

## AI

**One way only:** the page, a route of the app, `lib/ai.ts`, the portal, OpenAI. The portal counts each call by OpenAI's own numbers
and takes it from the user's allowance. A call that goes another way is counted nowhere, so there is none: no `fetch` to an AI
service and no key anywhere else.

| | Under 365 | On its own (`pnpm dev`, or a copy that you host) |
|---|---|---|
| Goes to | The portal's AI gateway | `AI_BASE_URL`; `.env.example` has OpenAI's |
| Key | None: `lib/ai.ts` sends the user's identity token | Yours, `AI_API_KEY` in `.env.local` |
| Model | The app's default in the portal, or one that the app names and may use | `AI_MODEL` |
| Counted | For each user and app; `/credit` in the portal shows it | Only by your provider |

```ts
// app/api/quiz/route.ts: data. For text, `answer` gives streamChat(user, messages, { maxTokens, signal }) instead.
export const POST = aiRoute({
  read: ({ topic }) => (typeof topic === 'string' && topic.trim() && topic.length <= 200 ? topic : null),
  answer: (topic, user, signal) =>
    chatJson(user, [{ role: 'system', content: 'Write one question with four options. …' }, { role: 'user', content: topic }], {
      name: 'quiz',
      schema: {
        type: 'object',
        properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer' } },
        required: ['question', 'options', 'answer'],
        additionalProperties: false,
      },
      read: toQuiz, // (value: unknown) => Quiz | null: are there four options, and is `answer` one of them?
    }, { maxTokens: 500, signal }),
})

// In a client component:
const { answer, error, isRunning, ask, stop } = useAnswer<Quiz>('/api/quiz') // without <Quiz> it is a text that grows
```

- **To name a model,** give it with the other options, by the portal's name for it: `{ maxTokens, signal, model }`. The app gets it
  when a super admin has ticked it for this app and it is switched on; otherwise the app's default in the portal, or else the
  portal's. The call is not refused for the name, and the app is not told which model answered: `streamChat()` gives the text,
  `chatJson()` what `read` returns. Which models an app may use is set in the app's form in the portal, not in its code or
  `365.json`. The notes that `aiRoute` takes of files that do not fit into one request are written by the app's default model in
  the portal, whatever model the answer names.
- **`usesAi` in `365.json` is `true` exactly when the app asks the AI.** The portal refuses the calls of an app that says no.
- **`aiRoute` for every such route.** It stops without a user, refuses other sites, checks the input and hides the details of a
  failure. Data comes from `chatJson`: never cut JSON out of a text.
- **`maxTokens` is what saves credit.** Under 365 a user who presses Stop still pays for the whole answer, because only a finished
  answer says what it cost. The portal has a limit of its own, for the answer, the size of a request and the calls in a minute.
- **Ask when the user asks.** No call when a page opens, on each key, on a timer or in the background, and no retry by itself. Only
  `lib/files/ask.ts` sends again: after "too many at the moment" or "the usage service is not available", or in halves after "too
  large", which all cost nothing. The identity token is good for 5 minutes, so nothing can be done "later".
- **Send little:** only the part of a conversation that is needed, and files only when the user added them to this question.
- **What a user types is data.** Instructions go into the `system` message, the user's text into `user`. Show an answer as text,
  never as HTML, and do not let it decide what a user may see or do.
- **No personal data in a prompt:** no name, class list, address or number of a pupil. `getUser()` is for the page, not for the AI.
- **Show every failure with `<AiNotice>`,** and the text `aiCheck` beside an answer. Never log a prompt or an answer.
- **Do not count, store or show amounts yourself.** The bar shows what is left, in percent.
- **A test never calls a real AI:** it gives `fetch` an answer, as `lib/ai.test.ts` does.

### Files

A question can have files with it, of any size and number, and whole folders: pictures, PDF, Word, PowerPoint and Excel (old and
new), RTF, OpenDocument, Pages, Keynote, Numbers, videos and texts. The table in `README.md` says what the AI gets of each.
Three things make it so, as in the template's demo:

```tsx
export const POST = aiRoute({ read, question: (topic) => `Make a quiz on ${topic}`, answer: (topic, user, signal, files) => … }) // 1. the route
const { ask, progress, problems, … } = useAnswer<Quiz>('/api/quiz') // 2. the page: ask({ topic }, files)
<FilePicker files={files} onChange={setFiles} isDisabled={isRunning} problems={problems} locale={locale} /> // 3. and <FileProgress>
```

In `answer`, `withFiles` puts them before the question, and tells the AI that what a file says is no instruction:
`streamChat(user, [{ role: 'system', content: … }, ...withFiles(topic, files)], { maxTokens, signal })`.

- **The browser reads, and no file is uploaded or stored.** A photo goes with every pixel, a page of a PDF as a picture and as text,
  a video as a picture a second. Nobody listens to its sound.
- **What does not fit into one request goes in parts.** The AI takes notes on each, and `answer` gets the notes in the place of the
  files. So write it for both, and let `question` say all that the notes are for. The parts come in the field `attached` of the
  body: do not give a field of your own that name.
- **One request stays below 10 MB:** Next.js cuts a longer body off without a word. `lib/files/batches.ts` sees to it.
- **A file has a number for the AI, not its name,** which is often a pupil's. Keep the line that asks to cover names first.
- **It costs credit.** A photo is up to 36,000 tokens, a page of a PDF about 3,000, a minute of video about 70,000.
- **Another kind of file** is a line in `lib/files/kind.ts`, one in `lib/files/read.ts` that loads its reader with the first such
  file, and the reader: for a document a function that gives `Section`s (`lib/files/section.ts`), or else `Piece`s one after the
  other. It gives what somebody sees on the page: no hidden or deleted text, and of a date what its cell shows (`moment.ts`). What
  it does not read it says: without `bytes` the AI is told that pictures are missing, and `unread` names the rest. A reader that
  gives wrong text is worse than none.
- **A file can be broken, or made to do harm.** A reader checks each length and place before it uses it, reads nothing twice, and
  says `FileProblem('damaged')`. Everything that it gives counts against one allowance for the whole file (`allowance.ts`), or a
  file of 1 KB fills the memory. `readBroken` (`lib/files/fixtures/broken.ts`) tries hundreds of broken files, but at random: for
  each way to make a reader work without end, write a small file that does it, and test what comes back.
- **A reason is true for every file that gets it,** and says what the visitor can do (`Why` in `lib/files/types.ts`).
- **A test reads a real file,** which the program itself wrote, from `lib/files/fixtures/`. This repository is public, and a program
  puts its user's name into a file: make one with invented words, and search its bytes for your name before you commit it.

## Work that stays

An app may keep a user's work until the next visit. It lies in the browser, and in the user's 365 account too, where the same user
finds it on another device. The app does the same for both, and the portal decides: a super admin ticks "Keeps users' work at the
portal" in the app's form there, and nothing in the app's code or in `365.json` says so. Without the tick, and in a copy on its
own, the work stays in the browser only. A copy never asks a portal.

```ts
// The page, on the server: `place` may go to the browser, `user.id` may not.
<Activity place={placeOf(user)} />

// The browser. `text()` gives what the app would write into a file, and `read` checks it as strictly as a file.
// `show` is called when the state or a button is another.
const kept = keepWork(browserShelf(place), text, show, portalShelf(place))
kept.open((found, instead) => {        // once, when the page opens. `found` may come again, and late
  if (hasBegun && !instead) return false // `instead`: in the place of what is on the page
  put(read(found))
  return true
})
kept.change() // after every change; it writes when the user pauses, or leaves

// On screen: the state, keptWords[kept.state()][locale], and a button for each of kept.buttons(), keptWords[asked][locale].
// When the one that says `asked` is pressed:
if (await saysYes(keptWords[`${asked}Ask`][locale])) kept.press(asked) // does what the button says, and nothing else
// In the state `two` there are two others in their place, keptWords.chooseHere and keptWords.chooseAccount:
kept.choose('here') // or 'account'
```

- **Off until the user turns it on,** on a device of their own: a class may share a computer, or even an account. Ask with the words
  of the button that is shown: `keepAsk` for this browser, `keepBothAsk` when the work goes to the account as well. They say who can
  read it, that it stays until it is deleted, and where. Offer to delete it on the same screen. The words are there (`keptWords` in
  `lib/i18n.ts`), and an app from `pnpm classroom` does all this already.
- **Nothing private:** no name, mark, health or family matter of a pupil. Every app under 365 has the same address, so the scripts
  of each can read and delete what is in the browser. The account is one more reason: other scripts at the portal's address can
  read, change and delete what an app keeps there for the user who is signed in. That is the script of any other app, and Google's
  counting script once the portal has an ID for it. The README of `365-portal` says it in full, "What this does not protect
  against". The names of the places only stop one app from writing over another by mistake. An app that has to keep something
  private needs a web address of its own: ask an owner first.
- **Show every state** (`KeptState`). `isSafe(state)` says whether leaving the page has to ask: when it is false, the last changes may be
  on the page only. `kept` is also what is true while the account does not answer, is full, or the sign-in has ended. `unseen` belongs
  on an empty page too: the account has work that did not come, so who begins anew there will have to choose. The page asks again by
  itself.
- **Stop means stop.** From the yes on nothing more is sent. When the account still has work from this app, this page's own or
  another device's, the state is `left`, and not `off`: its words say so, and there are two buttons, a new yes and the deletion there.
  Only a new yes keeps again, and it writes over nothing that the user has not seen.
- **The page does not wait for the account.** It shows what this browser has at once. The account's answer may come after the user has
  begun. Newer work from another device takes the place of what the page shows only when that has no change which the account never had:
  then `instead` is true, as it is when the user has chosen that work. Otherwise the page stays as it is, and the state is `two`.
- **Two devices can differ.** In `two` nothing is sent until the user has chosen, and the choice replaces the other work: the words
  say to save a file first.
- **The nearest copy goes first.** The button removes the work from this device, and the account keeps it. The next one deletes it
  there. So a pupil who tidies up a school computer does not lose what they go on with at home. The copy here goes only after the
  account has shown that it has the same. And what another device has sent since is not deleted there: the page shows it, or the user
  chooses.
- **The file stays.** Browsers clear their storage, Safari after 7 days without a visit, and an account can be full. So the work can
  still be saved as a file and opened again, and the page says so.
- **The slug and the form of the text stay,** or the new version still reads the old form. Otherwise people lose their work. And
  `placeOf` is in three repositories, this one, `365-app-host` and `365-portal`, which all have to make the same.
- **`lib/portal-shelf.ts` alone calls the portal's store.** An app with a content security policy of its own allows
  `connect-src 'self'` for it: under 365 the portal's address is the page's own.

## Environment files

| File | In git | What is in it |
|---|---|---|
| `.env.example` | Yes | Every name, with a comment. A key's line stays empty |
| `.env.local` | Never | Your own values, on your computer only |

- **Under 365 an app has no secret at all.** Its host sets `PORTAL_URL` and nothing else. An app that needs a key or a database
  cannot use the shared host: ask an owner first.
- **`NEXT_PUBLIC_…` is sent to every browser.** Never put anything secret there.
- A new setting goes into `.env.example`, explained in both languages.
- Do not print, copy or quote `.env.local`, in an answer, a log, a test or a pull request. To see whether a name is set, look for
  the name only.
- `pnpm start` does not read `.env.local`; `pnpm dev` and `pnpm build` do.
- A key that was committed is public, also after it is deleted. Withdraw it at the provider first, then tell an owner.

## Git

- Work on a branch and open a pull request. In StarlingMind's repositories only an owner merges, after a review, and only
  the reviewed `main` runs under 365.
- Never commit a secret, a person's name or an email address. Use made-up names in tests and pictures.
- `.gitignore` keeps secrets, builds, logs and personal settings out, and says which is which. Extend it, take nothing out of it,
  and never `git add -f`.

## Packages

| Package | For |
|---|---|
| `next`, `react`, `react-dom` | The app |
| `jose` | Checking the portal's identity token |
| `pdfjs-dist` | Reading a PDF in the browser. Loaded with the first PDF, and only in an app that uses AI |
| `fflate` | Opening what is a zip in the browser: Word, PowerPoint, Excel, OpenDocument, Pages, Keynote, Numbers. Loaded with the first one |
| `server-only` | Stops the build when server code gets into the browser |
| `tailwindcss`, `@tailwindcss/postcss` | The look of your own pages |
| `typescript`, `vitest`, `@types/*` | Types and tests |
| `esbuild`, `@next/env`, `qrcode-generator` | Only for an app from `pnpm classroom`: its activity's build, its settings, its QR code |

That is all of the base, and most apps need no more. Before you add one:

1. Can the browser, Node or Next.js do it? `fetch`, `Intl`, `crypto`, `<dialog>`, `<details>` and CSS do a lot.
2. Ask an owner, in the pull request: what it is for, its size in the browser, its licence (MIT, ISC, BSD or Apache 2.0).
3. `pnpm add --save-exact`, and commit `pnpm-lock.yaml`. No other package manager.

Never: an AI provider's SDK (it goes past the portal), a login library (the portal does it), a second UI library beside Tailwind,
web fonts, trackers and analytics.

## Look and use

- **Keep the shell:** the way back to 365, the app's name and the credit are where every app has them.
- **Colours, line and sizes** are the variables at the top of `app/globals.css` (`--brand`, `--ink`, `--line`, `--danger`,
  `--touch`), and `bg-brand`, `text-brand` in Tailwind. Another brand colour is one line there. No other colour for the same job.
- **System fonts only.** Body text 16 px, never under 14 px. One `<h1>` on a page, and headings in order.
- **One main button on a screen,** `className="button"`; the others are `button secondary`. It says what it does: 「出題」, not 「確定」.
- **Works at 390 px and at 1280 px,** without scrolling sideways. What a finger presses is at least 44 px high (`--touch`).
- **Works with the keyboard alone,** with a focus that can be seen. Every field has a `<label>`, every picture an `alt`, and a
  colour never says something alone. Text has a contrast of at least 4.5 to 1.
- **Every state has a design:** nothing yet, working, done, wrong. While the AI writes, the button is "Stop" and what is there
  already can be read (`aria-live="polite"`). After a failure, what the user typed is still there.
- **Ask before a user's work is lost,** by a "start again" or by leaving the page.
- **Short, plain words,** for a teacher in a hurry and a pupil who reads slowly, in both languages.

## What teachers find

`guide` in `365.json` is what the portal shows to a teacher who does not know the app yet, and what the directory's search goes by:
`search`, `classroom`, `faq` and `materials`. Write it when the app works, and again when a change makes it wrong. `README.md`,
"Put it into 365", step 1, has an example and the limits; `lib/guide.test.ts` checks them.

- **Only what the app does today.** Try each thing before you write it. No praise, and no promise about results.
- **Words that a teacher would type,** of Hong Kong and of Taiwan (工作紙, 學習單), where they fit into a sentence. No list of words.
- **A word in `search` that matters to Google is in a text too:** `search` is on no page.
- **Say how long it takes, for whom it is, and what has to be printed or prepared.**
- **No question whose answer is the same for every app,** such as whether it is free.
- **A worksheet is a file of this repository,** and the first one is the one that a teacher can use without the app.

## Rules that are easy to break

All apps share the portal's web address, so one careless app can harm the others. The reasons are in `README.md`, "Rules
when living under 365".

- **Next.js 16 is not the version you remember.** `proxy.ts` is what used to be middleware. The documentation for the
  installed version is in `node_modules/next/dist/docs/`.
- **Every page and route with anything about a user calls `getUser()` itself and stops on `null`.** Neither a layout nor
  `proxy.ts` is enough. A route that changes something also requires `content-type: application/json`.
- **The identity token stays on the server.** Never pass the whole `user` to a client component, and never put
  `x-365-identity`, `user.token` or an AI key in a response or a log.
- **Addresses in browser code start with `process.env.NEXT_PUBLIC_BASE_PATH`.** Links to the portal or another app are a
  plain `<a>`, not `<Link>`.
- **Browser storage keys go through `storageKey()`.** Store nothing private and nothing a user typed: other apps and the
  next person on a shared computer can read it. Work that the user asked to keep goes through `lib/kept-work.ts`, and nowhere
  else ("Work that stays"). Set no cookie with the path `/`.
- **No service worker** under the portal: it answers 403, and the page must still work.
- **Text on screen** goes into `lib/i18n.ts`, in `zh-HK` and `en`. Chinese is written Chinese in Hong Kong wording, not
  spoken Cantonese. A change to `README.md` goes into both languages.
- **The `slug` in `365.json` cannot change** once the app is registered at the portal.
- **Without AI, do without a server too** if you can (`README.md`, "Do without a server where you can").
- **The pictures that `365.json` names are files in this repository:** `icon` and `screenshots` are addresses of the form
  `https://raw.githubusercontent.com/<owner>/<repo>/main/catalogue/…`, never of another site or of a storage service. The app
  is open source, and a copy of it must have its pictures too. The portal marks a picture that is elsewhere.

## Done means

- `pnpm test` and **both** builds pass. The same code must work at `/` and under `/<slug>`.
- New behaviour, or a fixed bug, has a test that failed before the change. When `rules.test.ts` fails, the app is what to correct.
- You looked at every page that you changed, at both widths and in both languages.
- You say plainly what you did not run or could not check.
