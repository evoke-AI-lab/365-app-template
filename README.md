# 365 App template

[中文](#中文) | [English](#english)

---

## 中文

一個很輕的 Next.js 16 起點，用來寫可以放進 365 的 App，也可以抄走之後自己託管。裏面有：`getUser()`（取得現在的用戶）、`streamChat()` 和 `chatJson()`（呼叫 AI）、共用外殼、一個示範頁，以及 `365.json`（App 的自我介紹）。沒有資料庫，沒有登入程式，repo 裏沒有任何 key。

**365 是甚麼？** 365（<https://openstarling.com>）是 StarlingMind 的入口網站，放的是給學校用的免費開源 App。它暫時只列出 StarlingMind 自己的 App，所以第二節只適合自己營運入口網站的人，或與 StarlingMind 合作的人。入口網站本身的程式碼並不公開：這個 repo 只有 App 的 template，不能用來架設入口網站。其他人可以取用程式碼，獨立執行自己的 App（第一和第三節）。

App 有兩種執行方式：

| | 獨立模式（standalone） | 365 模式 |
|---|---|---|
| 用在哪裏 | 本機開發；抄走後自己託管 | 放在 365 之下 |
| 登入 | 沒有，永遠是一個固定的本機用戶 | 由 365 處理，App 沒有登入程式 |
| AI | 用你自己的 AI 服務和 key | 用 365 的 AI 閘口，App 沒有任何 key |
| 路徑 | `/` | `/<slug>`（`basePath`） |
| 怎樣選 | 不設定 `PORTAL_URL` | 建置（build）和執行時都設定 `PORTAL_URL` |

### 製作 DD365 課堂活動

使用 Node.js 24 及下文的 pnpm 版本。在根目錄執行 `pnpm install --frozen-lockfile`，再用 `pnpm classroom lab ../garden-lab` 建立一個可操作的新課堂。可選 `lab` 探究、`game` 遊戲、`studio` 創作或 `tool` 個人工具。四種共用教案、派題、儲存和回應 PDF。原有示範仍然可用。

[查看四種實際畫面、試教步驟和開發指引](classroom/README.md)

### 一、在本機跑起來

需要 Node.js 24 和 pnpm 10。

1. 取得程式碼。在 GitHub 按「Use this template」開一個新 repo，再 clone；或直接 clone 這個 repo：

   ```bash
   git clone https://github.com/evoke-AI-lab/365-app-template.git my-app
   cd my-app
   ```

2. 改成你自己的 App。打開 `365.json`，先改這四項：`name`（App 名稱，顯示在頁面頂部和瀏覽器分頁）、`tagline`（示範頁的標題）、`author`（作者）和 `repoUrl`（你自己 repo 的網址）。在獨立模式，你改了 `repoUrl` 之後，頁尾才會出現「在 GitHub 查看原始碼」，所以你的副本不會連到這個 template。其他欄位在放進 365 時才用得着（見第二節）。

3. 安裝：

   ```bash
   pnpm install
   ```

4. 複製環境設定檔：

   ```bash
   cp .env.example .env.local
   ```

5. 用文字編輯器打開 `.env.local`，在 `AI_API_KEY=` 後面貼上你自己的 OpenAI key。其他幾行已經填好；想用另一個與 OpenAI 相容的服務，檔案裏的說明會告訴你怎樣改。這個檔案不會進入 git，key 只可以放在這裏。
6. 啟動：

   ```bash
   pnpm dev
   ```

7. 在瀏覽器打開 <http://localhost:3651>。App 用你瀏覽器的語言顯示：中文或英文，兩者都不是就用中文。輸入一段文字，按「傳送」（英文版是「Send」），AI 會逐字回應。不用登入。

如果沒有填 key，頁面仍然會打開，但按「傳送」只會顯示「這裏尚未開通 AI。」；終端機會說明缺了哪一項。

接着改的地方：

- `app/page.tsx`（和 `app/DemoForm.tsx`）是示範頁，換成你自己的 App，同時刪去示範頁的測試 `app/page.test.ts`。其他測試不依賴示範頁，也不依賴 `365.json` 裏的 slug。
- `365.json` 的其他欄位是 App 在 365 的自我介紹（見下一節）。
- `lib/i18n.ts` 是所有畫面文字，每個字串都要有 `zh-HK` 和 `en`。
- 刪去用來產生其他 App 的 `classroom/`、`scripts/classroom.mjs`、它的測試，以及 `package.json` 裏 `classroom` 那一行；再執行 `pnpm remove esbuild @next/env qrcode-generator`，並刪去 `AGENTS.md`「Packages」裏它們那一行。
- 要用 AI，見下面「AI 怎樣運作」。App 不用 AI：把 `365.json` 的 `usesAi` 設為 `false`，並刪去 `app/api/chat/`。
- `pnpm test` 執行測試。其中 `rules.test.ts` 檢查 AI 只經 `lib/ai.ts`、`usesAi` 正確、repo 沒有 key，以及套件版本固定。

**用 AI 工具寫程式？** 規則全部在 `AGENTS.md`：怎樣由 template 開始、AI、`.env`、git、套件和介面設計。Claude Code（`CLAUDE.md`）和 Cursor（`.cursor/rules/365-app.mdc`）都會讀到同一份，所以只需要改 `AGENTS.md`。

**盡量不用伺服器。** StarlingMind 的共用主機會檢查每個 App：只有一頁，頁面除了用戶名稱之外人人相同，又沒有自己的 API（健康檢查除外）、Server Action 和 AI，就直接由檔案提供，同時打開的人數沒有上限。其他 App 要有自己的程序，打開時要等它啟動。所以計算和互動放在瀏覽器裏做，各個步驟放在同一頁，頁面不要在伺服器端讀取網址參數、cookie、日期或別處的資料；這些都可以在瀏覽器裏讀。圖片用 WebP，每張不超過 1 MB，整個 App 不超過 5 MB。

### AI 怎樣運作

瀏覽器呼叫 App 自己的 route，route 呼叫 `lib/ai.ts`，再由它呼叫 AI。整個 App 只有這一條路：

| | 365 模式 | 獨立模式 |
|---|---|---|
| 去哪裏 | 365 的 AI 閘口，再去 OpenAI | `AI_BASE_URL` |
| key | App 沒有 key，`lib/ai.ts` 送出用戶的憑證 | 你自己的 `AI_API_KEY` |
| 模型 | 入口網站為 App 設定的預設模型，或 App 指明而又可以使用的模型 | `AI_MODEL` |
| 用量 | 365 按 OpenAI 回報的 token 計算，記在用戶和 App 名下，由用戶的 AI 額度扣除 | 只有你的 AI 服務知道 |

所以在 365 之下，App 不用計算、儲存或顯示用量：頂部會顯示用戶還剩百分之幾，詳情在 365 的「額度和用量」頁。不經 `lib/ai.ts` 的呼叫（例如加入 OpenAI 的 SDK）不會被計算，所以不可以這樣做。

想指明模型的話，在 `streamChat()` 或 `chatJson()` 的選項加上 `model`，用入口網站裏的模型名稱。超級管理員已為這個 App 勾選該模型，而模型又在啟用中，App 才會得到它；否則用入口網站為 App 設定的預設模型，再不然用入口網站的預設模型。呼叫不會因為這個名稱而被拒絕，但 App 不會得知回答的是哪個模型：`streamChat()` 給的是文字，`chatJson()` 給的是 `read` 傳回的內容。App 可以用哪些模型，在入口網站的 App 表格裏設定，不在 App 的程式或 `365.json` 裏。檔案一次放不下時，`aiRoute` 讓 AI 為每一部分寫的筆記，一律由入口網站為 App 設定的預設模型撰寫，不論回答時指明哪個模型。獨立模式不理會這個選項，只看 `AI_MODEL`。

要用的只有五件：`aiRoute()` 建立 route，裏面用 `streamChat()` 取得文字，或用 `chatJson()` 按 JSON schema 取得資料（例如一份測驗）；在瀏覽器用 `useAnswer()` 顯示答案，用 `<AiNotice>` 說明為甚麼沒有答案。例子見 `app/api/chat/route.ts` 和 `app/DemoForm.tsx`，規則見 `AGENTS.md` 的「AI」。

#### 圖片、資料夾、PDF、文件和影片

用戶可以把檔案或整個資料夾加到問題裏，大小和數目不限。示範頁已經做好：在 route 加 `question`，在頁面用 `<FilePicker>`，再呼叫 `ask(body, files)`。

| 檔案 | AI 得到甚麼 |
|---|---|
| 相片、截圖 | 全部像素（最多約 3,000 萬），所以細字也看得清。拍攝地點等資料不會送出 |
| PDF | 每頁一張圖，連同頁上的文字；掃描本會用較高解像度 |
| Word、PowerPoint、Excel、OpenDocument（`.odt`、`.odp`、`.ods`） | 文字、表格、圖表的數字、講者備註和裏面的圖片 |
| 舊版 Office（`.doc`、`.ppt`、`.xls`）、RTF、Pages、Keynote、Numbers | 文字、表格和講者備註。裏面的圖片和圖表不會讀，AI 會知道這一點；要讀的話先存成 PDF |
| 影片 | 每秒一張畫面，一段影片最多 300 張，並附時間。聲音不會讀 |
| 文字、CSV、HTML、電郵（`.eml`）、字幕、程式碼 | 原文，包括 Big5 和 UTF-16 |

- **檔案由瀏覽器讀取，** 不會上傳到 App 的伺服器儲存。送出的只有讀到的圖片和文字，經 App 和 365 去到 OpenAI。
- **一次放不下就分開送。** AI 先為每一部分寫筆記，最後按筆記回答。中途失敗的話，再按一次「傳送」會由未讀的部分繼續，已讀的不用再付。
- **AI 只知道檔案的編號，** 不知道檔案名稱，除非用戶在問題中寫出名稱，因為檔案名稱常常是學生姓名。
- **AI 得到的，是讀者在頁面上看到的內容。** Word、RTF 和 `.odt` 的隱藏文字，以及修訂中已刪除的文字，都不會給 AI；隱藏的工作表則會照讀。註解會讀，但 `.xlsx`、`.pptx` 和 `.ppt` 的除外。日期和時間按儲存格的格式：只顯示月份的，就只有月份；`[h]:mm` 是時數。Symbol 字型的符號會變成相應的字，例如 Ω 和 ≤。
- **沒有讀的，AI 會知道：** 上面三種檔案的註解、數字旁邊的單位（例如貨幣）、Numbers 樞紐分析表的總計，以及只有原來字型才看得出的符號（AI 得到 �）。`.ods` 和 `.odp` 的隱藏文字則會照讀，AI 會知道可能有這些文字，但不知道是哪些。答案要靠這些的話，先把檔案存成 PDF。
- **讀不到的檔案** 會在旁邊寫明原因和可以怎樣做，其他照讀。不支援的有：有密碼的檔案、錄音、壓縮檔、Google 的連結檔（例如 `.gdoc`、`.gsheet`、`.gform`）、1997 年之前的 Office 格式（Word 95、PowerPoint 95、Excel 4 或更早），以及文字超過 5,000 萬字的 Word、PowerPoint、Excel、RTF、OpenDocument、Pages、Keynote 和 Numbers 檔案；純文字檔案（例如 CSV）沒有字數上限，但不可以大於 500 MB。Pages、Keynote、Numbers 讀 2013 年或以後的版本；沒有文字的只看首頁的圖片，更早的要檔案裏有 PDF 預覽才讀到。iPhone 的 HEIC 相片在 Safari 可以讀，在 Chrome 要先轉成 JPEG。
- **獨立模式：** 模型要懂得看圖。`gpt-6-luna` 可以。模型不認識 `detail: original` 的話，在環境變數設 `AI_PICTURE_DETAIL=high`。
- **沒有用 AI 的 App** 也帶着這些程式碼，但不會送到瀏覽器：`usesAi` 是 `false` 時，建置不會放入讀 PDF 的檔案。

### 二、放進 365

1. **填好 `365.json`。** 入口網站會讀這個檔案來填表。

   | 欄位 | 意思 |
   |---|---|
   | `slug` | App 的網址第一段，也就是 `basePath`。只可以用小寫英文、數字和 `-`，最多 40 字，要以英文或數字開頭，登記後不可以更改。不可以是 `api`、`apps`、`admin`、`credit`、`_next`、`login`、`logout`、`media`、`static`、`.well-known`、`auth`、`health`、`settings`、`en`。 |
   | `name` | App 名稱，`zh-HK` 和 `en` 各一個，最多 60 字。 |
   | `tagline` | 一句話簡介，顯示在目錄，`zh-HK` 和 `en` 各一個，最多 140 字。 |
   | `description` | 介紹，顯示在 App 頁，`zh-HK` 和 `en` 各一個，最多 4000 字。 |
   | `audiences` | 對象，至少一個：`teacher`、`student`、`admin`。 |
   | `subjects` | 科目，至少一個：`chinese`、`english`、`maths`、`stem`、`sen`、`cross`。 |
   | `levels` | 級別，至少一個：`primary`、`secondary`。 |
   | `usesAi` | `true` 或 `false`：App 有沒有用 365 的 AI 額度。 |
   | `licence` | 授權，例如 `MIT`。 |
   | `repoUrl` | 這個 App 的 GitHub 網址，形式是 `https://github.com/<owner>/<repo>`。頁尾的「在 GitHub 查看原始碼」和額度用完時的「複製這個 App」都連結到這裏。 |
   | `author` | 作者名稱（可不填）。 |
   | `screenshots` | 截圖網址的陣列，最多 10 個，可以是空陣列。每個都是這個 repo 內一個檔案的網址（見下文）。 |
   | `languages` | App 本身的內容用甚麼語言（可不填）：`zh`、`en`，或兩個都寫。目錄會把它顯示成標籤，訪客也可以按它篩選。入口網站介紹 App 的那一頁永遠是中英文都有，與這一欄無關。 |

   另外可以加 `guide`（給老師的資料，見下文）和 `icon`（圖示網址，可不填），`icon` 同樣是這個 repo 內一個檔案的網址。

   **圖片要放在 repo 內。** App 是開源的，所以圖示和截圖都是這個 repo 內的檔案，例如放在 `catalogue/`，複製 App 的人才會一併得到。`365.json` 寫的是 GitHub 直接送出檔案的網址：`https://raw.githubusercontent.com/<owner>/<repo>/main/catalogue/icon.png`。不要用其他網站或儲存空間的網址；入口網站的管理頁會標示不在 repo 內的圖片。

   **給老師的資料：`guide`（可不填）。** 老師用甚麼字詞找到這個 App、怎樣用它上一課、常問甚麼，以及可以帶走的檔案。入口網站把它放在 App 頁：第一份教材在頁面最前面，不用登入就可以下載。每一部分都可以不填；有填的文字要中英文都有，只有 `search` 可以只填一種語言。

   ```json
   "guide": {
     "search": {
       "zh-HK": ["A4", "目標設定", "新年目標", "班主任課", "習慣養成", "工作紙", "學習單"],
       "en": ["goal setting", "habit tracker", "printable"]
     },
     "classroom": {
       "zh-HK": "適合班主任課。學生先選一個目標，寫下第一步……",
       "en": "For a class teacher's period. Each student picks a goal and writes a first step…"
     },
     "faq": [
       {
         "question": { "zh-HK": "要用甚麼紙列印？", "en": "What paper does it need?" },
         "answer": { "zh-HK": "A4，直向。目標卡和整個月的日期格印在同一張紙上。", "en": "A4, upright. The card and the month's stamp chart are on one sheet." }
       }
     ],
     "materials": [
       {
         "url": "https://raw.githubusercontent.com/<owner>/<repo>/main/catalogue/print/blank.pdf",
         "name": { "zh-HK": "黑白手寫目標卡（A4）", "en": "Blank goal card in Chinese (A4)" }
       }
     ]
   }
   ```

   | 部分 | 上限 | 放在哪裏 |
   |---|---|---|
   | `search` | 每種語言 15 個，每個 40 字 | 只用於 365 目錄的搜尋，不會顯示在頁面 |
   | `classroom` | 1200 字 | App 頁的「課堂用法」 |
   | `faq` | 6 條，問題 120 字，答案 600 字 | App 頁的「常見問題」 |
   | `materials` | 6 個，名稱 80 字 | App 頁的「示範和教材」。只可以是這個 repo 內的 `.pdf`、`.docx`、`.pptx` 或 `.zip`，網址形式和圖片一樣，而且要寫 `main`：其他 branch 的檔案沒有人批准過 |

   怎樣寫：

   - 只寫 App 今天做得到的事。不自誇，不保證成效。
   - 用老師真的會輸入的字詞。香港和台灣叫法不同的（工作紙、學習單），放得進句子就一併寫。寫句子，不要寫一串關鍵字。
   - Google 看不到 `search`，所以重要的字詞也要在 `description`、`classroom` 或 `faq` 出現。
   - 寫明需時多久、適合誰、要列印或準備甚麼。
   - 不要寫每個 App 答案都一樣的問題。

   有一處不合規則，入口網站就整個 `guide` 都不用，繼續顯示上一個正確的。`pnpm test`（`lib/guide.test.ts`）會先說出錯在哪裏。StarlingMind 的 `365-app-NNN-…` 合併到 `main` 之後，入口網站一天之內會自己讀取；其他 App，或不想等，由超級管理員在 App 的修改頁按「現在讀取」。

2. **把程式碼放到 GitHub 的公開 repo，`365.json` 在預設 branch 上。** 入口網站從那裏讀 `365.json`，上架也要求是公開 repo。

3. **為 365 建置。** 365 模式在建置時決定：`PORTAL_URL` 會把 `basePath` 固定成 `365.json` 裏的 slug，所以建置時一定要設定，執行時也要設定同一個值。`PORTAL_URL` 是入口網站的網址，例如：

   ```bash
   PORTAL_URL=https://365.example.com pnpm build
   ```

   為 365 建置的程式，如果啟動時沒有 `PORTAL_URL`，會故意拒絕所有請求（回應是 503：頁面顯示一頁簡短的「這個 App 尚未完成設定」，不提設定細節；API 路徑回 JSON，訊息為 `Misconfigured: PORTAL_URL is required for a portal build.`），不會當作獨立模式執行，否則所有人都會被當成那個本機用戶。健康檢查 `/<slug>/api/health` 這時也回 503，所以入口網站的「測試連線」會說 App 未為這個入口網站設定好，主機的健康檢查也不會通過。

4. **部署到它自己的網址。** StarlingMind 的 365 入口網站在 Azure App Service 上運行，每個 App 在那裏有自己的 web app；這個入口網站接受 `https://<name>.azurewebsites.net` 形式的 App 網址（自己營運入口網站的人，要自己設定允許的名單）。這個 template 用 GitHub Actions 部署到那裏（`.github/workflows/deploy.yml`）：每次 push 到 `main`，先測試，再為入口網站建置、打包（`scripts/package-azure.mjs`）、送到 web app，然後等健康檢查通過，並確認沒有憑證的請求會被拒絕。未設定 repository 變數 `AZURE_WEBAPP_NAME` 之前，它不會部署任何東西，所以託管在其他地方的 App 只會被測試。在 Azure 刪除 App 的 web app 之前，要先在入口網站刪除這個 App（只按「下架」不足夠，因為超級管理員仍然可以打開草稿），否則其他人可能取得空出來的網址，收到入口網站轉送過去的訪客。

   在 365 之下只執行 App 經過審閱的 `main`。所以要保護 `main`，令所有改動都經 pull request 加入；publish profile 要放在名為 `production`、只有 `main` 可以使用的 GitHub environment，不要放在 repository 層級。放在 repository 層級的話，任何 branch 的 workflow 都讀得到它，可以部署未經審閱的程式碼。

   用 Azure App Service 的話，要設定：

   - GitHub 上：repository 變數 `AZURE_WEBAPP_NAME`（web app 的名稱）和 `PORTAL_URL`（入口網站的網址，`https://` 加主機名稱，後面不加任何東西）；environment `production` 的 secret `AZURE_WEBAPP_PUBLISH_PROFILE`（web app 的 publish profile 全文）。
   - web app 上：Node 24；啟動指令 `HOSTNAME=0.0.0.0 node server.js`；應用程式設定 `PORTAL_URL`（同一個值）、`WEBSITE_RUN_FROM_PACKAGE` = `1`、`SCM_DO_BUILD_DURING_DEPLOYMENT` = `false`；開啟「SCM Basic Auth Publishing Credentials」，否則 publish profile 會被拒絕；健康檢查路徑 `/<slug>/api/health`。

   以上各項可以用一個指令做好。先用 `az login` 和 `gh auth login` 登入，然後在 App 的資料夾執行：

   ```bash
   pnpm setup:deploy --app <web app 名稱> --group <resource group> --plan <App Service plan> --portal https://365.example.com
   ```

   這樣只會讀取，然後列出有甚麼要改；加上 `--apply` 才會真的改。已經正確的設定不會再動，所以隨時可以再執行。它會建立 web app（未有的話），做好上面的設定，另外令它只接受 HTTPS、不接受 FTP。在 GitHub 上，它會設定兩個變數，建立只有 `main` 可以使用的 environment `production`，把 publish profile 存成它的 secret，並為 `main` 加上保護規則（已有保護就不動）。publish profile 等於 web app 的密碼：它由 `az` 直接交給 `gh`，不會顯示在畫面，也不會寫進任何檔案。健康檢查路徑和 Always On 要等 App 有回應才設定，所以第一次部署後請再執行一次。`--only azure` 或 `--only github` 只做其中一邊，讓兩個人可以各做各的；GitHub 那一邊要讀取 publish profile，所以也要登入 `az`。建立 environment 和保護 `main` 可能要由 repo 的管理員做。

   任何主機都需要：

   - Node.js 24。
   - `pnpm install`、`pnpm build`、`pnpm start`。
   - 環境變數：`PORTAL_URL`（建置和執行都要，值相同）；可選 `BRAND_NAME`（App 內顯示的產品名稱，預設 `365`）、`PORT`（預設 3651）、`HOST`（預設 `localhost`；要讓其他電腦連入，設為 `0.0.0.0`）。365 模式**不用**任何 `AI_*` 變數。
   - 健康檢查：`GET /<slug>/api/health`，不需要登入，正常時回 `200` 和 `{"ok":true,"slug":"<slug>"}`；為 365 建置但啟動時沒有 `PORTAL_URL`，就回 `503` 和 `{"ok":false,"error":"misconfigured"}`。其他頁面和 API 路徑沒有入口網站簽發的憑證都回 401（Next.js 自己的 `/_next/static/` 和 `/favicon.ico` 不經過這道閘）。

5. **由 365 的超級管理員登記。** 到入口網站的「管理 App」，按「新增 App」：貼上 repo 網址，按「讀取」（用 `365.json` 填好欄位）；「App 放在哪裏」選「託管在這裏」，在「App 伺服器的網址」填上第 4 步得到的網址（`https://` 開頭，在本機試用時例外，見下面；只填網址，不要加路徑；入口網站自己會加上 `/<slug>`，而且主機要在入口網站允許的名單內）；按「測試連線」；最後按「上架」。App 會即時出現在目錄，也可以打開（入口網站在多部伺服器上運行時，其他伺服器最多一分鐘後跟上）。

   `365.json` 的 `slug` 要和登記的 slug 一樣，「測試連線」會檢查 `/<slug>/api/health` 回答的 slug。不一樣就不會通過。

在 365 模式，App 沒有 AI key，也沒有登入程式；入口網站的 AI 閘口暫時只接受文字訊息。

#### 在本機的入口網站之下試用

需要有權存取 `365-portal` 這個 repo（它是私人的），在同一部電腦上有這個入口網站，並且可以用超級管理員登入（見它的 README）。

沒有存取權的話，略過以下步驟：以獨立模式執行 App（見第一節），其餘靠這個 template 的測試（`pnpm test`，包括閘門和身份憑證的檢查）和 CI 裏的 365 建置（`.github/workflows/ci.yml`，每次 push 都為 365 建置一次，並檢查 `basePath` 是 `365.json` 裏的 slug）。兩者都不會在真正的入口網站之下執行你的 App。

1. 在入口網站的資料夾執行 `pnpm mock-ai`（代替真正的 AI 服務），並確認入口網站的 `.env.local` 有 `ALLOW_LOCAL_UPSTREAM=true`（預設就是這樣），入口網站才會接受 `localhost` 的 App 網址。
2. 啟動入口網站（`pnpm dev`，在 <http://localhost:3650>），以超級管理員登入。
3. 在這個 App 的資料夾為本機的入口網站建置，然後在 3651 埠啟動：

   ```bash
   PORTAL_URL=http://localhost:3650 pnpm build
   PORTAL_URL=http://localhost:3650 pnpm start
   ```

4. 在入口網站的「管理 App」按「新增 App」。手動填表（repo 已經在 GitHub 的話，可以按「讀取」），slug 要和 `365.json` 的一樣（template 是 `demo`）。「App 放在哪裏」選「託管在這裏」，「App 伺服器的網址」填 `http://localhost:3651`。按「測試連線」，再按「上架」或「儲存為草稿」。
5. 打開 <http://localhost:3650/demo>（`demo` 換成你的 slug）。

直接打開 <http://localhost:3651/demo> 沒有入口網站簽發的憑證，只會顯示「請由 365 進入」。

### 三、抄走之後自己託管

獨立模式需要三個環境變數：`AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL`，對象是任何與 OpenAI 相容的服務；`AI_REASONING_EFFORT` 可不填，說明見 `.env.example`。不要設定 `PORTAL_URL`。

```bash
pnpm install
pnpm build
AI_BASE_URL=https://api.example.com/v1 AI_API_KEY=你的-key AI_MODEL=模型名稱 pnpm start
```

- `pnpm start` **不會**讀取 `.env.local`（`pnpm dev` 和 `pnpm build` 會）。請在主機的環境變數或啟動指令裏設定這些變數。
- 預設在 <http://localhost:3651>。用 `PORT` 改埠號；要讓其他電腦連入，設 `HOST=0.0.0.0`。
- 可選：`BRAND_NAME`，你的產品或學校名稱，會加在瀏覽器分頁標題的 App 名稱後面。不設定就只顯示 App 名稱。
- 獨立模式沒有登入：任何連得上這個網址的人都可以用你的 AI key。只放在自己的電腦，或放在你自己的登入或網絡限制之後。

### App 可以從 `getUser()` 得到甚麼

`getUser()`（`lib/user.ts`）在伺服器端回傳現在的用戶，沒有用戶時回傳 `null`：

- `id`：用戶的識別碼。
- `name`：顯示名稱。
- `userType`：`school` 或 `personal`（獨立模式是 `local`）。
- `schools`：所屬學校，每間有 `id`、`name` 和 `role`（`ADMIN`、`TEACHER` 或 `STUDENT`）；個人帳戶是空陣列。
- `locale`：介面語言，`zh-HK` 或 `en`。在 365 模式是用戶在入口網站選的語言；在獨立模式是瀏覽器語言（`Accept-Language`）中第一個 App 懂的語言，沒有就是 `zh-HK`。
- `token`：入口網站簽發的憑證，`streamChat()` 用它呼叫入口網站的 AI 閘口；獨立模式是 `null`。它只可以留在伺服器：不要把整個 `user` 傳給 client component，只傳需要的欄位（示範頁只傳 `locale`）。

沒有電郵地址。獨立模式永遠回傳同一個本機用戶：`id` 是 `local`，沒有學校；只有 `locale` 跟隨瀏覽器。

在 365 模式，入口網站每次轉送請求都簽發一個新的身份憑證，有效 5 分鐘；App 會接受它 5 分鐘，再加最多 30 秒，讓入口網站和 App 伺服器的時鐘可以相差一點。

### 放在 365 之下要守的規矩

所有 App 共用一個網域，所以有這些規矩。template 已經照做，你加新東西時也要守：

1. **每個顯示或改動用戶資料的頁面和 route handler，都要自己呼叫 `getUser()`，是 `null` 就停。** `proxy.ts` 是第一道閘，這是第二道鎖；layout 保護不了頁面，因為 Next.js 會獨立渲染每個頁面。
2. **不要加根目錄的 catch-all 頁面（`app/[...slug]`），除非裏面呼叫 `getUser()`。** 找不到的靜態檔案的請求可能不經過閘門就到達這種頁面。
3. **所有連結和資源都經 `basePath`；** 在瀏覽器端的程式用 `process.env.NEXT_PUBLIC_BASE_PATH` 組成 API 網址（例如 `` `${process.env.NEXT_PUBLIC_BASE_PATH}/api/chat` ``）。因為 365 模式下 App 在 `/<slug>` 之下，獨立模式則在 `/`，這樣兩種模式都對。
4. **連結到入口網站或其他 App 用普通的 `<a>`，不用 `<Link>`。** 跨 App 一定要整頁載入，`<Link>` 只在同一個 App 內換頁。
5. **不要把 `x-365-identity`（用戶的憑證）傳到瀏覽器、client component、回應或 log。** 它等於用戶的身份，也用來動用他的 AI 額度。`getUser()` 回傳的 `token` 只留在伺服器。
6. **不要設定路徑是 `/` 的 cookie；瀏覽器儲存空間的 key 一律用 `storageKey()`（`lib/storage.ts`）。** 網域上所有 App 都讀得到所有瀏覽器儲存空間和 cookie：`storageKey()` 只是避免 key 互相覆蓋，不會隱藏任何東西，所以私人資料不要放在那裏。瀏覽器儲存空間在登出後仍然保留，學校的公用電腦上下一位用戶也看得到，所以用戶輸入的內容（例如提示、草稿）也不要放在那裏；示範頁就甚麼都沒有儲存。唯一例外是用戶自己選擇保留的作品，只可以用 `lib/kept-work.ts`：作品會留在這部裝置；如果超級管理員在入口網站的 App 表格容許，也會存入用戶的 365 帳戶（`lib/portal-shelf.ts`）。不要在作品寫下私人資料，因為入口網站網址上的其他程式碼也可以讀取、更改和刪除這些作品。詳情和做法見 `AGENTS.md` 的「Work that stays」。
7. **會改動資料的 API route，要求 `content-type: application/json`**，示範的 `app/api/chat/route.ts` 就是這樣。跨網站的 HTML 表單送不出這個類型，這樣可以擋住其他網站偽造的請求；但擋不住同一網域上的其他 App，它們可以用訪客的身份呼叫你的 route（所以第 1 條的 `getUser()` 檢查仍然要做，而且只加入信任的 App）。
8. **`next/image` 可以用，但不會優化圖片**（`next.config.ts` 已設定）。在入口網站之下，Next.js 的圖片優化器取不到 App 自己的圖片。
9. **App 不可以有 service worker，** 所以沒有離線模式，沒有推送通知，也不可以用依賴 service worker 的 PWA 外掛程式。所有 App 共用入口網站的網址，一個 App 的 service worker 連入口網站自己的頁面也可以代為回應，而且 App 下架後仍然留在瀏覽器。因此，瀏覽器下載 service worker 的程式檔時，入口網站會回 403，`navigator.serviceWorker.register()` 會失敗（reject）。註冊 service worker 的程式一定要處理這個失敗（例如加上 `.catch()`），讓頁面照常運作。獨立模式不受影響。

### 授權

這個 template 以 MIT 授權條款發佈（見 `LICENSE`）。你可以使用、修改、發佈和出售副本，包括作商業用途；你自己寫的部分可以用其他授權條款。副本必須保留 StarlingMind 的版權聲明和授權條款全文。最簡單的做法是保留 `LICENSE` 原有的文字，再加上你自己的版權聲明。template 按原樣提供，不附帶任何保證。

---

## English

A very light Next.js 16 starter for apps that live in 365, and that you can also copy away and host yourself. It contains `getUser()` (the current user), `streamChat()` and `chatJson()` (call the AI), a shared shell, a demo page and `365.json` (the app's introduction). There is no database, no login code and no key in the repo.

**What is 365?** 365 (<https://openstarling.com>) is StarlingMind's portal of free, open source apps for schools. For now it lists only StarlingMind's own apps, so part 2 is for people who run a portal themselves or work with StarlingMind. The portal's own code is not public: this repo holds only the template for an app, and you cannot set up a portal from it. Everyone else can take the code and run their app on its own (parts 1 and 3).

An app runs in one of two modes:

| | Standalone | 365 mode |
|---|---|---|
| Used for | Local development; hosting a copy yourself | Apps living under 365 |
| Login | None; always one fixed local user | Handled by 365; the app has no login code |
| AI | Your own AI service and key | 365's AI gateway; the app holds no key |
| Paths | `/` | `/<slug>` (`basePath`) |
| How to choose | Do not set `PORTAL_URL` | Set `PORTAL_URL` when you build and when you run |

### Build a DD365 classroom activity

After `pnpm install --frozen-lockfile`, run `pnpm classroom lab ../garden-lab` to make a new sibling project. Choose `lab`, `game`, `studio` or `tool`. Each includes a working example, lesson plans, assignments, local saving and PDF responses. The original demo remains available.

[See the four examples, classroom walkthrough and authoring guide](classroom/README.md#english)

### 1. Run it on your machine

You need Node.js 24 and pnpm 10.

1. Get the code. On GitHub press "Use this template" to make a new repo and clone that, or clone this repo directly:

   ```bash
   git clone https://github.com/evoke-AI-lab/365-app-template.git my-app
   cd my-app
   ```

2. Make it yours. In `365.json`, change these four first: `name` (the app's name, at the top of the page and in the browser tab), `tagline` (the heading of the demo page), `author`, and `repoUrl` (the address of your own repo). In standalone mode the footer link "View the source on GitHub" appears only once you have changed `repoUrl`, so your copy never links to this template. The other fields matter when you put the app into 365 (part 2).

3. Install:

   ```bash
   pnpm install
   ```

4. Copy the environment file:

   ```bash
   cp .env.example .env.local
   ```

5. Open `.env.local` in a text editor and paste your own OpenAI key after `AI_API_KEY=`. The other lines are filled in already; for another OpenAI-compatible service, the comments in the file say what to change. This file never goes into git, and it is the only place for the key.
6. Start it:

   ```bash
   pnpm dev
   ```

7. Open <http://localhost:3651> in a browser. The app is in your browser's language: English or Chinese, and Chinese when it is neither. Type something and press "Send" (「傳送」 in Chinese); the AI answers as it writes. No login.

Without the key, the page still opens, but "Send" only shows "AI is not switched on here yet."; the terminal says what is missing.

What to change next:

- `app/page.tsx` (with `app/DemoForm.tsx`) is the demo page. Replace it with your own app and delete the demo's tests, `app/page.test.ts`, with it. The other tests depend neither on the demo page nor on the slug in `365.json`.
- The other fields of `365.json` introduce the app in 365 (see the next part).
- `lib/i18n.ts` holds every string on screen; each one needs `zh-HK` and `en`.
- Delete what makes other apps: `classroom/`, `scripts/classroom.mjs`, its test, and the `classroom` line in `package.json`. Then run `pnpm remove esbuild @next/env qrcode-generator`, and delete their line under "Packages" in `AGENTS.md`.
- To use AI, see "How AI works" below. An app without AI: set `usesAi` to `false` in `365.json`, and delete `app/api/chat/`.
- `pnpm test` runs the tests. Among them, `rules.test.ts` checks that AI goes through `lib/ai.ts` only, that `usesAi` is right, that the repo holds no key, and that packages have exact versions.

**Do you write code with an AI tool?** All the rules are in `AGENTS.md`: how to start from the template, AI, `.env`, git, packages, and the look. Claude Code (`CLAUDE.md`) and Cursor (`.cursor/rules/365-app.mdc`) are both led to it, so `AGENTS.md` is the only one to change.

**Do without a server where you can.** StarlingMind's shared host looks at each app. When it has one page, the same for everybody but for the user's name, and no API of its own (besides the health check), no Server Action and no AI, it is answered from files, and any number of people can open it at once. Any other app needs a process of its own, which has to start first. So calculate and react in the browser, show the steps of a task on one page, and do not read the address's parameters, cookies, the date or data from elsewhere on the server: the browser can read all of these. Use WebP for pictures, at most 1 MB each and 5 MB for the whole app.

### How AI works

The browser calls a route of the app, the route calls `lib/ai.ts`, and that calls the AI. An app has only this one way:

| | 365 mode | Standalone |
|---|---|---|
| Goes to | 365's AI gateway, and from there to OpenAI | `AI_BASE_URL` |
| Key | The app has none; `lib/ai.ts` sends the user's identity token | Your own `AI_API_KEY` |
| Model | The app's default in the portal, or one that the app names and may use | `AI_MODEL` |
| Use | 365 counts it by the tokens that OpenAI reports, for that user and app, and takes it from the user's AI credit | Only your AI service knows |

So under 365 an app does not count, store or show use: the bar on top shows what percentage the user has left, and 365's "Credit and usage" page the rest. A call that goes past `lib/ai.ts` (with OpenAI's SDK, for example) is not counted, so do not make one.

To name a model, add `model` to the options of `streamChat()` or `chatJson()`, by the portal's name for it. The app gets that model when a super admin has ticked it for the app and it is switched on; otherwise the app's own default in the portal, or else the portal's default. The call is not refused because of the name, but the app is not told which model answered: `streamChat()` gives the text, `chatJson()` what `read` returns. Which models an app may use is set in the app's form in the portal, not in the app's code or `365.json`. The notes that `aiRoute` takes of files that do not fit into one request are written by the app's default model in the portal, whatever model the answer names. A copy on its own ignores the option: `AI_MODEL` decides there.

There are only five things to use: `aiRoute()` makes the route, and in it `streamChat()` gets a text, or `chatJson()` gets data in the shape of a JSON schema (a quiz, for example); in the browser `useAnswer()` shows the answer, and `<AiNotice>` says why there is none. See `app/api/chat/route.ts` and `app/DemoForm.tsx` for an example, and "AI" in `AGENTS.md` for the rules.

#### Pictures, folders, PDF, documents and video

A user can add files or a whole folder to a question, of any size and number. The demo page has it all: `question` in the route, `<FilePicker>` on the page, and `ask(body, files)`.

| File | What the AI gets |
|---|---|
| Photo, screenshot | Every pixel (up to about 30 million), so that small print can be read. Where it was taken is not sent |
| PDF | A picture of each page, and the text on it; a scan at a higher resolution |
| Word, PowerPoint, Excel, OpenDocument (`.odt`, `.odp`, `.ods`) | The text, tables, the numbers of charts, speaker's notes, and the pictures inside |
| Old Office (`.doc`, `.ppt`, `.xls`), RTF, Pages, Keynote, Numbers | The text, tables and speaker's notes. Pictures and charts inside are not read, and the AI is told so; to have them read, save the file as a PDF first |
| Video | A picture a second, at most 300 for one video, each with its time. The sound is not read |
| Text, CSV, HTML, email (`.eml`), subtitles, code | As it is, also in Big5 and UTF-16 |

- **The browser reads the files.** None is stored on the app's server. Only the pictures and texts that were read are sent, through the app and 365, to OpenAI.
- **What does not fit into one request goes in parts.** The AI takes notes on each part, and answers from the notes. After a failure, "Send" goes on with the parts that are missing; what was read is not paid for again.
- **The AI knows a file by its number,** and by its name only when the user writes the name in the question, because the name is often a pupil's.
- **The AI gets what a reader of the page gets.** Hidden text in Word, RTF and `.odt` is not given to it, and nor is text that was deleted while changes were followed; a hidden sheet is read. Comments are read, but not those of `.xlsx`, `.pptx` and `.ppt`. A date or a time is given as far as its cell shows it: only the month where there is only the month, and hours for `[h]:mm`. A symbol of the font Symbol becomes its letter, such as Ω or ≤.
- **What is not read, the AI is told:** the comments of those three kinds, the unit beside a number (a currency, for example), the totals of a pivot table in Numbers, and a symbol that only its own font explains, for which the AI gets a �. Hidden text in `.ods` and `.odp` is read like the rest, and the AI is told that there may be some, but not which it is. When the answer depends on these, save the file as a PDF first.
- **A file that cannot be read** says beside it why, and what to do, and the others are read. Not supported are files with a password, sound recordings, zips, links to anything at Google (such as `.gdoc`, `.gsheet`, `.gform`), formats of Office from before 1997 (Word 95, PowerPoint 95, Excel 4 or older), and Word, PowerPoint, Excel, RTF, OpenDocument, Pages, Keynote and Numbers files with more than 50 million characters of text. A plain text, such as a CSV, may have any number of characters, but not more than 500 MB. Pages, Keynote and Numbers files are read from the versions of 2013 on; one without text gives only the picture of its first page, and an older one is read when it has a PDF preview inside. Safari reads the HEIC photos of an iPhone; for Chrome they have to be JPEG first.
- **Standalone:** the model has to understand pictures. `gpt-6-luna` does. If yours does not know `detail: original`, set `AI_PICTURE_DETAIL=high` in the environment.
- **An app without AI** has this code too, but no browser gets it: with `usesAi` set to `false` the build leaves out what reads a PDF.

### 2. Put it into 365

1. **Fill in `365.json`.** The portal reads this file to fill in its form.

   | Field | Meaning |
   |---|---|
   | `slug` | The first part of the app's address, and its `basePath`. Lower-case letters, digits and `-` only, at most 40 characters, starting with a letter or digit; it cannot be changed once registered. It must not be `api`, `apps`, `admin`, `credit`, `_next`, `login`, `logout`, `media`, `static`, `.well-known`, `auth`, `health`, `settings` or `en`. |
   | `name` | The app's name, one for `zh-HK` and one for `en`, at most 60 characters. |
   | `tagline` | One line shown in the directory, `zh-HK` and `en`, at most 140 characters. |
   | `description` | Shown on the app's page, `zh-HK` and `en`, at most 4000 characters. |
   | `audiences` | Who it is for, at least one of `teacher`, `student`, `admin`. |
   | `subjects` | At least one of `chinese`, `english`, `maths`, `stem`, `sen`, `cross`. |
   | `levels` | At least one of `primary`, `secondary`. |
   | `usesAi` | `true` or `false`: whether the app uses 365's AI credit. |
   | `licence` | The licence, for example `MIT`. |
   | `repoUrl` | This app's GitHub address, in the form `https://github.com/<owner>/<repo>`. The footer link "View the source on GitHub" and the "copy this app" link shown when credit runs out both go there. |
   | `author` | The author's name (optional). |
   | `screenshots` | An array of screenshot addresses, at most 10; it may be empty. Each is the address of a file in this repository (see below). |
   | `languages` | The languages of the app's own content (optional): `zh`, `en`, or both. The directory shows them as tags, and visitors can filter by them. The portal's own page about the app is always in both languages, whatever this says. |

   You can also add `guide` (for teachers, see below) and `icon` (the address of an icon, optional), which is a file in this repository as well.

   **Pictures go into the repository.** The app is open source, so its icon and its screenshots are files in this repository, for example under `catalogue/`: whoever copies the app then has them too. `365.json` names them by the address from which GitHub serves the file itself: `https://raw.githubusercontent.com/<owner>/<repo>/main/catalogue/icon.png`. Do not use an address of another site or of a storage service; the portal's admin pages mark a picture that is not in the repository.

   **For teachers: `guide` (optional).** The words with which a teacher finds the app, how a lesson uses it, what they ask, and files to take along. The portal shows it on the app's page: the first file is at the very top, and nobody has to sign in for it. Each part is optional; a text that is there is there in both languages, and only `search` may have one language alone.

   ```json
   "guide": {
     "search": {
       "zh-HK": ["A4", "目標設定", "新年目標", "班主任課", "習慣養成", "工作紙", "學習單"],
       "en": ["goal setting", "habit tracker", "printable"]
     },
     "classroom": {
       "zh-HK": "適合班主任課。學生先選一個目標，寫下第一步……",
       "en": "For a class teacher's period. Each student picks a goal and writes a first step…"
     },
     "faq": [
       {
         "question": { "zh-HK": "要用甚麼紙列印？", "en": "What paper does it need?" },
         "answer": { "zh-HK": "A4，直向。目標卡和整個月的日期格印在同一張紙上。", "en": "A4, upright. The card and the month's stamp chart are on one sheet." }
       }
     ],
     "materials": [
       {
         "url": "https://raw.githubusercontent.com/<owner>/<repo>/main/catalogue/print/blank.pdf",
         "name": { "zh-HK": "黑白手寫目標卡（A4）", "en": "Blank goal card in Chinese (A4)" }
       }
     ]
   }
   ```

   | Part | Limit | Where it goes |
   |---|---|---|
   | `search` | 15 in each language, 40 characters each | Only the search of the 365 directory; it is never on a page |
   | `classroom` | 1200 characters | "In class" on the app's page |
   | `faq` | 6; question 120 characters, answer 600 | "Questions" on the app's page |
   | `materials` | 6; name 80 characters | "Demo and materials" on the app's page. Only a `.pdf`, `.docx`, `.pptx` or `.zip` in this repository, at an address like that of a picture, and with `main` in it: nobody has approved a file on another branch |

   How to write it:

   - Only what the app does today. No praise, and no promise about results.
   - Words that a teacher would really type. Where Hong Kong and Taiwan use different ones (工作紙, 學習單), both, if they fit into a sentence. Sentences, not a list of words.
   - Google does not see `search`, so a word that matters is in `description`, `classroom` or `faq` too.
   - How long it takes, for whom it is, and what has to be printed or prepared.
   - No question whose answer is the same for every app.

   With one mistake the portal takes nothing of the `guide`, and goes on showing the last one that was right. `pnpm test` (`lib/guide.test.ts`) says before that where the mistake is. The portal reads StarlingMind's `365-app-NNN-…` by itself within a day of a merge into `main`; for any other app, or to have it at once, a super admin presses "Read now" on the app's edit page.

2. **Put the code in a public GitHub repo, with `365.json` on the default branch.** The portal reads `365.json` from there, and publishing needs a public repo.

3. **Build for 365.** 365 mode is chosen at build time: `PORTAL_URL` fixes the `basePath` to the slug in `365.json`, so it must be set when you build, and you must set the same value when you run. `PORTAL_URL` is the portal's address, for example:

   ```bash
   PORTAL_URL=https://365.example.com pnpm build
   ```

   A build made for 365 and started without `PORTAL_URL` refuses every request on purpose (the answer is 503: a page gets a short "This app is not set up yet" page that gives no configuration details; an API path gets JSON with the message `Misconfigured: PORTAL_URL is required for a portal build.`), instead of running as standalone: otherwise it would serve everyone as the local user. Its health check `/<slug>/api/health` then answers 503 too, so the portal's "Test connection" says the app is not set up for this portal, and a host's health check fails.

4. **Deploy it to its own address.** StarlingMind's 365 portal runs on Azure App Service, where each app has a web app of its own; that portal accepts app addresses of the form `https://<name>.azurewebsites.net` (someone who runs their own portal sets their own list of allowed hosts). This template deploys there with GitHub Actions (`.github/workflows/deploy.yml`): each push to `main` is tested, built for the portal, packaged (`scripts/package-azure.mjs`) and sent to the web app; the run then waits for the health check and checks that a request without a token is refused. It deploys nothing until the repository variable `AZURE_WEBAPP_NAME` is set, so an app that is hosted somewhere else is only tested. Before you delete an app's web app in Azure, delete the app in the portal (unpublishing is not enough, because super admins can still open a draft); otherwise somebody else could claim the freed address and receive the visitors the portal sends there.

   Only the reviewed `main` of an app runs under 365. Protect `main`, so that changes come in by pull request, and store the publish profile in a GitHub environment named `production` that only `main` may use, not at repository level. At repository level a workflow on any branch could read it and deploy code that nobody has reviewed.

   For Azure App Service, set:

   - On GitHub: the repository variables `AZURE_WEBAPP_NAME` (the web app's name) and `PORTAL_URL` (the portal's address: `https://` and the host name, with nothing after it); the secret `AZURE_WEBAPP_PUBLISH_PROFILE` in the environment `production` (the whole text of the web app's publish profile).
   - On the web app: Node 24; the startup command `HOSTNAME=0.0.0.0 node server.js`; the app settings `PORTAL_URL` (the same value), `WEBSITE_RUN_FROM_PACKAGE` = `1` and `SCM_DO_BUILD_DURING_DEPLOYMENT` = `false`; "SCM Basic Auth Publishing Credentials" switched on, or the publish profile is refused; the health check path `/<slug>/api/health`.

   One command sets all of this up. Sign in with `az login` and `gh auth login`, then in the app's folder:

   ```bash
   pnpm setup:deploy --app <web app name> --group <resource group> --plan <App Service plan> --portal https://365.example.com
   ```

   As it stands it only reads, and lists what it would change; add `--apply` to make the changes. What is right already is left alone, so it can be run again at any time. It creates the web app if there is none, gives it the settings above, and makes it accept HTTPS only and no FTP. On GitHub it sets the two variables, creates the environment `production` that only `main` may use, stores the publish profile as its secret, and adds a rule that protects `main`, unless it is protected already. The publish profile is a password for the web app: it goes from `az` straight to `gh`, and is never shown or written to a file. The health check path and Always On are set only once the app answers, so run the command once more after the first deployment. `--only azure` or `--only github` does one half, so that two people can each do theirs; the GitHub half reads the publish profile, and so needs `az` too. Creating the environment and protecting `main` may take an admin of the repository.

   Any host needs:

   - Node.js 24.
   - `pnpm install`, `pnpm build`, `pnpm start`.
   - Environment variables: `PORTAL_URL` (at build and at run, the same value); optional `BRAND_NAME` (the product name shown in the app, default `365`), `PORT` (default 3651) and `HOST` (default `localhost`; set `0.0.0.0` to accept connections from other machines). In 365 mode no `AI_*` variable is needed.
   - A health check: `GET /<slug>/api/health`, open without login, answers `200` and `{"ok":true,"slug":"<slug>"}` when healthy, and `503` with `{"ok":false,"error":"misconfigured"}` for a build made for 365 started without `PORTAL_URL`. Every other page and API path answers 401 without the identity token the portal signs (Next.js's own `/_next/static/` and `/favicon.ico` skip this gate).

5. **A super admin of 365 registers it.** On the portal's "Manage apps" page choose "Add an app": paste the repo URL and press "Read" (it fills the form from `365.json`); under where the app lives choose "Hosted here" and put the address from step 4 in "App server address" (starts with `https://`, except when trying it on one machine, see below; the address only with no path, because the portal adds `/<slug>` itself, and its host must be on the portal's list of allowed hosts); press "Test connection"; then "Publish". The app appears in the directory and opens at once (if the portal runs on more than one server, the others follow within a minute).

   The `slug` in `365.json` must equal the slug that is registered: "Test connection" checks the slug that `/<slug>/api/health` answers, and fails if it differs.

In 365 mode the app has no AI key and no login code; the portal's AI gateway accepts text messages only for now.

#### Try it under a local portal

You need access to the `365-portal` repository, which is private, the portal on the same machine, and a super admin who can sign in to it (see its README).

Without access, skip the steps below: run the app on its own (part 1), and for the rest rely on this template's tests (`pnpm test`, which cover the gate and the identity token) and on the portal build in its CI (`.github/workflows/ci.yml`, which builds the app for 365 on every push and checks that its `basePath` is the slug in `365.json`). Neither runs your app under a real portal.

1. In the portal's folder run `pnpm mock-ai` (a stand-in for a real AI service), and check that the portal's `.env.local` has `ALLOW_LOCAL_UPSTREAM=true` (the default), so the portal accepts an app address on `localhost`.
2. Start the portal (`pnpm dev`, at <http://localhost:3650>) and sign in as a super admin.
3. In this app's folder, build it for the local portal and start it on port 3651:

   ```bash
   PORTAL_URL=http://localhost:3650 pnpm build
   PORTAL_URL=http://localhost:3650 pnpm start
   ```

4. In the portal choose "Manage apps" → "Add an app". Fill in the form by hand (or press "Read" if the repo is on GitHub), with the same slug as in `365.json` (`demo` for the template). Under "Where the app runs" choose "Hosted here" and enter `http://localhost:3651` as the "App server address". Press "Test connection", then "Publish" or "Save as draft".
5. Open <http://localhost:3650/demo> (with your slug in place of `demo`).

Opened directly, <http://localhost:3651/demo> has no identity token signed by the portal and only shows "Please open this app from 365".

### 3. Host it yourself

Standalone mode needs three environment variables: `AI_BASE_URL`, `AI_API_KEY` and `AI_MODEL`, pointing at any OpenAI-compatible service. `AI_REASONING_EFFORT` is optional; `.env.example` says when you need it. Do not set `PORTAL_URL`.

```bash
pnpm install
pnpm build
AI_BASE_URL=https://api.example.com/v1 AI_API_KEY=your-key AI_MODEL=model-name pnpm start
```

- `pnpm start` does **not** read `.env.local` (`pnpm dev` and `pnpm build` do). Set these variables in your host's environment or in the start command.
- It listens on <http://localhost:3651> by default. Change the port with `PORT`; set `HOST=0.0.0.0` to accept connections from other machines.
- Optional: `BRAND_NAME`, the name of your product or school, shown after the app's name in the browser tab. Without it, only the app's name is shown.
- Standalone mode has no login: anyone who can reach the address can use your AI key. Keep it on your own computer, or behind your own login or network restrictions.

### What an app can rely on from `getUser()`

`getUser()` (`lib/user.ts`) returns the current user on the server, or `null` when there is none:

- `id`: the user's identifier.
- `name`: the display name.
- `userType`: `school` or `personal` (`local` in standalone mode).
- `schools`: the user's schools, each with `id`, `name` and `role` (`ADMIN`, `TEACHER` or `STUDENT`); empty for a personal account.
- `locale`: the interface language, `zh-HK` or `en`. In 365 mode it is the one chosen at the portal; in standalone mode it is the first of the browser's languages (`Accept-Language`) that the app knows, or `zh-HK` when it knows none.
- `token`: the identity token the portal signed, which `streamChat()` uses to call the portal's AI gateway; `null` in standalone mode. It stays on the server: never pass `user` whole to a client component, pass only the fields it needs (the demo passes only `locale`).

There is no email address. In standalone mode it always returns the same local user: `id` is `local`, no schools; only `locale` follows the browser.

In 365 mode the portal signs a fresh identity token for every request it forwards, valid for 5 minutes; the app accepts it for those 5 minutes plus up to 30 seconds, so the portal's clock and the app server's may differ a little.

### Rules when living under 365

Every app shares one domain, so these rules apply. The template already follows them; keep to them when you add things:

1. **Every page and route handler that shows or changes anything user-specific calls `getUser()` itself and stops on `null`.** `proxy.ts` is the gate and this is the second lock; a layout cannot protect a page, because Next.js renders each page on its own.
2. **Do not add a root catch-all page (`app/[...slug]`) without calling `getUser()` in it.** Requests for missing static files can reach such a page without passing the gate.
3. **All links and assets go through `basePath`;** client code builds API URLs from `process.env.NEXT_PUBLIC_BASE_PATH` (for example `` `${process.env.NEXT_PUBLIC_BASE_PATH}/api/chat` ``). In 365 mode the app lives under `/<slug>` and standalone under `/`, so this one form is right in both.
4. **Links to the portal or to other apps are a plain `<a>`, not `<Link>`.** Moving between apps must be a full page load; `<Link>` only changes pages inside one app.
5. **Never send `x-365-identity` (the user's token) to the browser, into a client component, a response or a log.** Anyone holding it can act as that user and spend their AI credit. The `token` that `getUser()` returns stays on the server.
6. **Do not set cookies with path `/`; browser storage keys go through `storageKey()` (`lib/storage.ts`).** Every app on the domain can read all browser storage and cookies: `storageKey()` only stops keys overwriting each other and hides nothing, so nothing private goes there. Browser storage also outlives sign-out, so on a shared school computer the next person sees it: keep what users type (prompts, drafts) out of it too. The demo stores nothing. The one exception is work that the user has chosen to keep, through `lib/kept-work.ts` only: it stays on this device, and goes into the user's 365 account too when a super admin has allowed that in the app's form at the portal (`lib/portal-shelf.ts`). Nothing private goes into it, because other scripts at the portal's address can read, change and delete that work too. "Work that stays" in `AGENTS.md` says more about it, and how it is done.
7. **API routes that change anything require `content-type: application/json`,** as `app/api/chat/route.ts` does. A cross-site HTML form cannot send that type, so this stops requests forged by other websites. It does not stop other apps on the same domain, which can call your routes as the visitor (so rule 1's `getUser()` check still applies, and only trusted apps are added).
8. **`next/image` works but is unoptimised** (already set in `next.config.ts`). Under the portal, Next.js's image optimiser cannot fetch the app's own images.
9. **An app cannot have a service worker,** so it has no offline mode and no push messages, and cannot use a PWA plugin that depends on one. Every app shares the portal's address, so one app's service worker could answer for the portal's own pages, and it would stay in the browser after the app is taken down. The portal therefore answers 403 when the browser downloads a service worker's script, and `navigator.serviceWorker.register()` rejects. Code that registers one must handle that (for example with `.catch()`), so that the page still works. Standalone mode is not affected.

### Licence

This template is released under the MIT licence (see `LICENSE`). You may use, change, publish and sell copies, also commercially, and put what you write yourself under another licence. A copy must keep StarlingMind's copyright line and the full text of the licence. The simplest way is to leave the text in `LICENSE` as it is and add your own copyright line. The template comes as it is, without any warranty.
