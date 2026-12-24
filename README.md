# 雲端華佗｜症狀與商品查詢

純靜態、免後端的手機優先查詢網頁，收錄 qsenow.com「雲端華佗」商品目錄共 **847 筆**（資料日期：2026-12-24 台北時間）。

線上網址：<https://qsenow-huatuo.github.io/>

## 功能

- 輸入症狀、身體部位、中醫方劑或穴位即可即時查詢
- **繁簡互通**：輸入簡體（如「头痛」「过敏」「牙齿」）也能找到繁體商品
- **同義詞擴展**：例如「睡不著」→ 失眠／睡眠，「過敏」→ 皮膚癢疹／蕁麻疹／花粉症，「腰痛」→ 下背痛／坐骨神經痛／閃到腰
- 多關鍵字相關度排序：商品名稱 > 分類 > 校正說明，並加強完全符合的整句
- 關鍵字標示（名稱與說明中以螢光標示）
- 常見症狀快捷按鈕、分類篩選（30 多個雲端華佗子分類）、排序（相關度／名稱／使用費）
- 商品卡片：分類、校正使用費（0 點顯示「公益免費」）、執行時間（約 X 分鐘）、可展開的完整校正說明、「複製商品名稱」、「前往商品頁」
- 每次顯示 30 筆，可按「顯示更多」
- 支援網址參數：`?q=失眠`、`?q=放血&cat=疼痛區`

> 開啟 qsenow.com 商品頁需要會員登入。

查詢結果僅依商品名稱、分類與校正說明比對，僅供參考，不能取代專業醫療診斷或治療建議。

## 檔案結構

```
index.html              首頁
404.html                找不到頁面
styles.css              樣式（手機優先，無外部 CDN）
favicon.svg             網站圖示
manifest.webmanifest    加到主畫面用
.nojekyll               讓 GitHub Pages 直接提供靜態檔
js/app.js               介面邏輯（ES module）
js/search.js            搜尋、排序、分類、顯示格式
js/synonyms.js          症狀／中醫同義詞群組與快捷按鈕
js/zh.js                繁簡字對照與正規化
data/products.csv       商品資料（UTF-8 with BOM）
data/products.json      網站讀取的商品資料
scripts/build_data.py   由 CSV 產生 JSON
tests/search.test.mjs   搜尋測試
```

商品欄位：`id, title, category, categoryId, desc, url, pointS, runTime`

- `pointS`：校正使用費（點），`0` 表示公益免費
- `runTime`：執行時間（秒），畫面顯示為約幾分鐘
- `url`：`https://www.qsenow.com/product/d/{id}?c={categoryId}`

## 更新資料

將新的商品 CSV 放到 `data/products.csv` 後執行：

```bash
python3 scripts/build_data.py --updated-at "2026-12-24 16:25 (UTC+8)"
```

## 本機預覽與測試

```bash
python3 -m http.server 8080
# 開啟 http://127.0.0.1:8080/

node --test tests/search.test.mjs
```

## 部署

推送到 `main` 或手動執行 `.github/workflows/deploy.yml` 後，GitHub Actions 會把此靜態網站部署到 GitHub Pages。

GitHub Pages 設定：Settings → Pages → Source 選 **GitHub Actions**。
