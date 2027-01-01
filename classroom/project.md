## 在本機試教

這個示例毋須 AI 金鑰或登入。使用 Node.js 24 和 pnpm 10。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

1. 先開啟[活動](http://localhost:3651/#PRESET1)，操作一次再按「復原」。開啟[另一個情境](http://localhost:3651/#PRESET2)，比較同一套工具如何回答兩個問題。
2. 開啟[教師備課](http://localhost:3651/?prepare=20#PRESET1)，選 5、10 或 20 分鐘，預覽教案，再投影第二步。
3. 用獨立視窗開啟[學生任務](http://localhost:3651/?ddstep=2#PRESET1)。學生保留原題並獨立操作。老師翻頁不會改變學生的答案。只有公開可達的網址才適合製作二維碼。
4. 「檔案」可儲存能繼續編輯的作品。取消下載後離頁仍應有提示。找到檔案後才確認。作答的 PDF 可自行交給老師，在教師頁匯入比較。編輯中的作品不會自動交回。
5. 示範數據留在本頁。清除、關閉、系統回收分頁或當機有機會遺失未儲存工作。離頁提示不能取代儲存。在自己的裝置上可按「在這部裝置保留」，下次在同一瀏覽器打開時作品仍在。在 365 之下，如果超級管理員在入口網站的 App 表格勾選了保留用戶的作品，按鈕會是「在這部裝置及 365 帳戶保留」，同一用戶在另一部裝置打開時也會看到作品。瀏覽器可能會清除它，所以仍要另存作品檔。共用裝置上不要使用，並請妥善處理下載的檔案。

## 修改活動

- 先改 `365.json` 的名稱、兩種語言的說明、作者和儲存庫網址。登記前選定唯一的 `slug`。`lesson/release.json` 的 `key` 是作品識別碼，公開日序 `day` 可以獨立更改。日序不會替入口網站排期。
- 在 `lib/i18n.ts` 設定題目、教師提示、三種課時和介面用字。保留穩定的題號。變更題意時建立新題號及相容規則。
- 在 `lesson/profile.mjs` 設計操作、資料驗證、觀察摘要及呈現。在 `lesson/drawing.mjs` 和 `lesson/activity.css` 調整插圖及排版。保留不需拖曳的操作。
- `app/profile.test.ts` 要測試學科規則。`app/classroom.test.ts` 保護登入、作品、分享與師生介面。只從受信任、驗證過的結構產生圖像，匯入內容不可當作 HTML。
- 以 `pnpm test`、`pnpm build` 和 `PORTAL_URL=https://example.invalid pnpm build` 檢查兩種模式。另在真實裝置檢查觸控、鍵盤、讀屏、實際印刷及登入後的任務。審閱前不要啟用部署。

## Try a lesson locally

This example needs Node.js 24 and pnpm 10. It needs no AI key or sign-in. Run the three commands above.

1. Change one property in the [activity](http://localhost:3651/#PRESET1), undo, and try the [other preset](http://localhost:3651/#PRESET2).
2. In the [teacher view](http://localhost:3651/?prepare=20#PRESET1), select 5, 10 or 20 minutes. Check the plan and project step two.
3. Open the [student task](http://localhost:3651/?ddstep=2#PRESET1) in another window. A task stays on its assigned step. Only reachable hosts offer a scannable link.
4. Files saves editable work. Cancel a download and check that leaving still prompts. Confirm only after finding the file. The student can return a separate response PDF for the teacher to import. No automatic collection or remote screen control takes place.
5. Save before leaving or handing over a shared device. A closed or evicted tab can lose unsaved work. On your own device, “Keep on this device” brings the work back in the same browser. Under 365, when a super admin has ticked “Keeps users' work at the portal” in the app's form, the button is “Keep here and in my 365 account”, and the same user finds the work on another device too. The browser may clear it, so save a file as well. Take care of downloaded files.

## Extend the example

Set the name, translations, author and real repository in `365.json` before registration. Keep the registered slug and saved-file key stable. The optional display day in `lesson/release.json` cannot schedule a release. Edit `lib/i18n.ts` for prompts and coaching. Preserve task codes or migrate older work. Change `lesson/profile.mjs` for interactions, validation and evidence. Keep imported content out of HTML. Update the drawing, CSS and `app/profile.test.ts` together. Preserve the common guard and classroom tests.

Check `pnpm test`, `pnpm build` and `PORTAL_URL=https://example.invalid pnpm build`. Also test touch, keyboard, screen readers, printing and a real signed-in handoff before release. Keep deployment disabled pending review.
