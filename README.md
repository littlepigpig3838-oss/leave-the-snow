# 別管那雪

第一人稱鏟雪遊戲。老宅的雪又積滿了，天亮前把它清完。每清出一塊，屋主就替你點亮一盞燈。

- 六個區域，各有不同的雪：粉雪、雪丘、濕雪、厚冰、及胸的深雪、屋頂雪崩
- 15 件小任務、6 件遺物、14 個成就、兩種結局
- 每件工具的每項數值都能單獨升級
- 三個存檔、可改按鍵、支援手把

## 開始玩

**[點這裡直接在瀏覽器裡玩](https://littlepigpig3838-oss.github.io/leave-the-snow/)**

請用電腦上的 Chrome 或 Edge，需要滑鼠和鍵盤。第一次要下載約 21 MB。進度存在你自己的瀏覽器裡。

## 操作

| 按鍵 | 動作 |
|---|---|
| 滑鼠左鍵 | 按住連續鏟雪；抱著雪袋時丟出去 |
| 滑鼠右鍵 | 按住綁雪袋；看著雪袋時抱起來 |
| W A S D、空白鍵、Shift | 走動、跳、衝刺 |
| 1 2 3 4 或滾輪 | 徒手、雪鏟、破冰斧、吹雪機 |
| F、E、V、Tab | 滾雪球、互動、標示殘雪、日誌 |

## 開發者：在自己的電腦上執行

需要 Node.js。下面的網址只有在執行 `npm run dev` 之後，在同一台電腦上才打得開。

```powershell
npm install
npm run dev
```

然後開啟 http://localhost:5188 。

`npm run release` 會產生 `release/別管那雪.exe`（Windows，雙擊就能玩）。它用電腦上的 Edge 或 Chrome 開視窗，存檔放在旁邊的 `save-data` 資料夾。


`npm test` 測雪地、經濟與地圖邏輯，`npm run sim` 用模擬玩家估計節奏，`npm run build` 檢查型別並建置。

- `src/tasks.ts`：小任務。`src/awards.ts`：成就。`src/menu.ts`：選單。`src/input.ts`：按鍵與手把。`src/plants.ts`：灌木與枯樹。
- `tools/launcher.cjs`、`tools/release.mjs`：打包成單一執行檔。
- `src/snow.ts`：雪地高度圖（純邏輯）。負值代表已清空，用來讓雪緣平滑。
- `src/tools.ts`：徒手、雪鏟、破冰斧、吹雪機的動作、時間與量。
- `src/economy.ts`：價格、升級表、解鎖門檻。調平衡改這裡，再跑 `npm run sim`。
- `src/world.ts`：區域、雪厚、垃圾桶、冰塊、屋頂雪堆、遺物位置與碰撞。
- `src/cycle.ts`：工具動作時間。`src/tuning.ts`：設定。
- `src/ui.ts`、`src/store.ts`：介面與瀏覽器存檔。
- `src/scene.ts`、`src/particles.ts`、`src/audio.ts`：場景、雪塊、即時合成音效。
- `src/assets.ts`、`src/post.ts`：素材載入、覆雪材質、環境遮蔽與光暈。
- `tools/pack.mjs`：把 `assets-src/` 的原始素材壓縮到 `public/a/`。

素材來自 [Poly Haven](https://polyhaven.com)，CC0 授權。
