# DD365 課堂範本 · Classroom starters

[English](#english) · [回到主範本](../README.md)

學生第一次打開便能動手，教師可直接派發其中一步。先選學生要完成的事，再選介面。四個示例共用一個校園種植主題，方便看出操作有何不同。它們沒有編入正式日程。

| | 學生要做甚麼 | 第一題 | 第二題 | 首週可參考的做法 |
| --- | --- | --- | --- | --- |
| [探究 lab](examples/lab.png) | 只改一個變量，比較兩個結果 | G16 圍欄長 16 米 | G20 改用 20 米 | 香港地形實驗室、三面砌圖、數理插圖工作室 |
| [遊戲 game](examples/game.png) | 按規則選路，從結果修正策略 | W1 走過兩株幼苗 | W2 繞過石塊 | 收買佬！ |
| [創作 studio](examples/studio.png) | 演出、讓同伴猜、只改一個細節 | S1 用停頓表達猶豫 | S2 改變結尾 | 手繪紙偶片場 |
| [個人工具 tool](examples/tool.png) | 在不同日子持續記錄，保留可編輯的成果 | D1 幼苗高度 | D2 葉片數目 | 年度目標設定 |

![校園小菜圃。同一長度的圍欄圍成兩個不同面積的菜圃。](examples/lab.png)

## 建立第一個課堂

在範本根目錄使用 Node.js 24 和專案指定的 pnpm。第一行安裝開發工具，第二行只建立指定的一個新資料夾。可將 `lab` 換成 `game`、`studio` 或 `tool`。

```sh
pnpm install --frozen-lockfile
pnpm classroom lab ../garden-lab
cd ../garden-lab
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

- 目標資料夾須位於範本以外，父資料夾已存在。程式拒絕覆寫，亦不會複製現有 Git 歷史、工作檔或 `.env.local`。產生專案時不會建立儲存庫、登記或上架。
- 資料夾名稱預設用作 `slug`。可在建立時指定 `--slug garden-lab`。範本只檢查本機格式，登記前要再核對是否可用。舊作品依靠穩定的 `key` 及題號開啟。
- `--day 032` 只示範已獲編配日序的寫法。未定日子時省略，畫面顯示 ◇。日序可在 `lesson/release.json` 更新。**正式開放日期及香港時間由入口管理**，請勿因調動日子而更改已登記的網址。
- 產生的應用程式不用 AI，預設 `usesAi: false`。要加入 AI，跟新專案 `AGENTS.md` 的「AI」一節做，再把 `usesAi` 改為 `true`；AI 只經 365 入口，用量記在使用者的額度。獨立版在瀏覽器使用。進入 365 時保留 `getUser()`、入口的登入限制及返回連結。開發人員不需要把任何密鑰交給學生。

## 用兩個視窗驗收

1. 教師打開[20 分鐘教案](http://localhost:3651/?prepare=20#G16)。先問「用同一條圍欄，是否一定種到同樣多的菜？」學生先預測。按「教學」選第二步，預覽投影和派題內容。
2. 學生用另一個視窗打開[第二步](http://localhost:3651/?ddstep=2#G16)，保留 3 × 5 的菜圃，再加闊一米。比較 15 和 16 平方米。老師切換投影片，學生仍看見獲派的問題。
3. 學生把觀察加入回應，寫一句自己的解釋，再下載功課 PDF。教師可以直接閱讀，或匯入原檔與另一個答案並排比較。只傳送題號和步驟的連結不會代交功課。跨裝置派題要用學生可連線且有權進入的網址。
4. 作品要留待下次編輯時，另行儲存 `.dd365` 作品檔。分別取消作品及 PDF 下載，離頁提示應保留。找到正確檔案後才確認，確認其中一份不應清除另一份的提示。改動後要再儲存。關閉分頁或裝置斷電仍可能遺失未儲存資料。
5. 按「在這部裝置保留」，改一步，關閉分頁再打開，作品應自動出現。用兩個分頁先後改動，後改的一頁應提示不再自動保留。按「不再保留」後重新載入，頁面應回到最初的樣子。給老師的回應不會保留。在 365 之下，如果超級管理員在入口網站的 App 表格勾選了保留用戶的作品，按鈕會是「在這部裝置及 365 帳戶保留」，同一用戶在另一部裝置打開時也會看到作品；兩部裝置的作品不同時，頁面會請用戶選擇繼續使用哪一份。停止保留後，如果 365 帳戶內仍有作品，頁面會有兩個按鈕：再次保留，或從帳戶刪除。本機試用沒有入口網站，看不到這部分。

| 手機上選路 | 在分鏡中加入停頓 | 分辨零和未量度 |
| --- | --- | --- |
| ![送水路線](examples/game-phone.png) | ![種子分鏡](examples/studio-phone.png) | ![幼苗觀察](examples/tool-phone.png) |

## 改成另一課

| 要改的部分 | 在新專案中的位置 | 驗收重點 |
| --- | --- | --- |
| 雙語題目、引導及教案 | `lib/i18n.ts` 的 `activity` | 兩個情境各有預測、操作、說明、學習成果及 5／10／20 分鐘安排。每個情境有追問和課末檢查。 |
| 學科模型及畫面 | `lesson/profile.mjs`、`lesson/drawing.mjs`、`lesson/activity.css` | `initial` 和 `valid` 定義合法作品。`change` 實作規則。`render` 繪圖。`reading` 只傳遞學生選擇加入的簡短觀察。 |
| 操作、作品及派題 | `lesson/activity.mjs`、`lesson/work.mjs`、`lesson/room/` | 維持復原、重做、收據和版本檢查。課堂步驟及學生回答各自保存。不要把輸入內容放入網址。只有用戶選擇保留的作品可以留在瀏覽器和用戶的 365 帳戶，並只經 `lib/kept-work.ts`，由 `lib/browser-shelf.ts` 和 `lib/portal-shelf.ts` 存放。 |
| 圖示、名稱、來源 | `lesson/resources/app-icon.svg`、`365.json` | 先換上自己的圖示、名稱、學段、作者、授權、實際原始碼網址及預覽圖。登記前核對兩種語言。 |
| 測試 | `app/profile.test.ts`、`app/classroom.test.ts` | 故意使用錯誤檔案、舊收據或不合法的操作，核對進度是否保留。 |

改善整批新作時，在本範本修改 [題材與互動](profiles/)、[共用課堂](starter/lesson/)、[雙語介面](desk.ts.in) 或[產生程序](../scripts/classroom.mjs)。已建立的專案各自獨立，後續修改需透過各自的分支審閱。請勿重新產生到舊資料夾。

### 送審前

執行以下指令，並用同一個活動分別驗證兩個模式。另以實際裝置檢查觸控、鍵盤、讀屏、投影、列印及登入後派題。確認第三方素材有合適授權。公開分支只放合成示例。交由擁有人審閱後再決定合併和部署。

```sh
pnpm test
pnpm build
PORTAL_URL=https://example.invalid pnpm build
node scripts/package-azure.mjs
```

## English

Use the existing demo when you only need the base app. To start a classroom activity, run the first command block above from the template root. Choose a new sibling directory and one profile. Each makes a standalone project that retains the portal identity check and home link. The command does not create a repository, register a slot, run a deployment or copy local credentials. The new app starts without AI calls. To add them, follow "AI" in its `AGENTS.md` and set `usesAi` to `true`: they go through the 365 portal only, which counts them for the user.

| Profile | Learning action | Two starting points |
| --- | --- | --- |
| [lab](examples/lab.png) | Keep a baseline and vary one constraint | Compare rectangles with a 16 m fence, then a 20 m fence. |
| [game](examples/game.png) | Use a rule, get feedback and revise a path | Visit two seedlings, then avoid a different set of rocks. |
| [studio](examples/studio.png) | Make a short performance and ask a partner what changed | Adjust a pause or change a final frame. |
| [tool](examples/tool.png) | Reopen private work across seven observations | Record height and leaf count. Preserve zero and missing readings separately. |

### A two-window walkthrough

Open the [teacher plan](http://localhost:3651/?prepare=20#G16) and assign step two. In a separate [student window](http://localhost:3651/?ddstep=2#G16), keep a 3 by 5 garden and increase the width by one metre. Ask why 15 square metres became 16 with the same fence. Advance the board and check that the pupil is still answering the assigned prompt. Repeat with the other preset. Use a reachable, authorised host for another device.

Students choose which observation to include. A response PDF can be read directly or returned through a school channel for side-by-side discussion. An editable `.dd365` project is separate. Cancel each download and check the leave warning. Confirm a copy only after finding it. Further edits invalidate the receipt. Work stays in the tab, with no background submission, unless the user presses “Keep on this device”: then it is back on the next visit in the same browser. Try that too, with a reload, with two tabs, and with “Stop keeping”. A response to the teacher is never kept. Under 365, when a super admin has ticked in the app's form at the portal that users' work is kept there, the button is “Keep here and in my 365 account”, and the same user finds the work on another device. When the two devices differ, the page asks which work to go on with. Who stops while the account still has work gets two buttons: to keep it again, or to delete it there. A local trial has no portal and does not show this.

### Author and verify

- Author two bilingual activities and the 5, 10 and 20 minute plans in `lib/i18n.ts`. Include a prediction, an observable change, an explanation, a follow-up and an exit check. Use `lesson/profile.mjs` for the subject rule, renderer and observation. Keep its state bounded and validated. Test it in `app/profile.test.ts`.
- The generated `lesson/activity.mjs`, `lesson/work.mjs` and `lesson/room/` coordinate undo, file receipts, projection, pinned assignments and PDF returns. Exercise the contract in `app/classroom.test.ts`. Keep tokens server-side, leave private data out of links and browser storage, let `lib/browser-shelf.ts` alone open that storage and `lib/portal-shelf.ts` alone call the portal's store, and respect the configured base path.
- Review `365.json`, including the actual source URL, levels, media, credits and rights. Choose the slug before registration. Keep it, the work key and task codes stable. `--day` changes the display label only. Omit it until a day is assigned. The portal owns the release schedule in Hong Kong time.
- Run the verification block above. Test a signed-in task, real touch devices, keyboard, assistive technology, projection and print. Use synthetic work for reviews and obtain owner approval before merging.
- For future projects, change [the example profiles](profiles/), [shared classroom](starter/lesson/), [copy](desk.ts.in) or [generator](../scripts/classroom.mjs) here. Existing projects keep their own code. Port fixes by review branch and never overwrite a classroom project.

The QR library's notice is in [the generated notices](starter/notices/dd365-kit/QR-LICENSE.txt). Replace the demonstration identity and review visual and media rights before publishing your own edition.
