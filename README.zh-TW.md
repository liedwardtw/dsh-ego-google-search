# dsh-ego-google-search（多引擎網路搜尋）

[English](README.md)

讓 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness)
的 `web_search` 改用一條「引擎優先鏈」：Google／Bing／DuckDuckGo 由你本機的
[ego-browser（ego lite）](https://github.com/citrolabs/ego-lite) 執行；若被封鎖
（例如 Google 出現 CAPTCHA），會自動換下一個引擎，不用再手動重試。

| 引擎 | 方式 | 需要金鑰？ |
| --- | --- | --- |
| `google`、`bing`、`ddg` | 本機 ego-browser | 免 |
| `ddg-lite`、`ddg-html`、`bing-http` | 直接 HTTP 抓取 | 免（可能被限速） |
| `searxng` | 自建 SearXNG（`format=json`） | 免 |
| `wikipedia`、`hn`、`npm` | 公開 API | 免 |
| `exa`、`brave` | 官方 JSON API | **需要**（`EXA_API_KEY`／`BRAVE_API_KEY`） |

每次瀏覽器搜尋都會開一個全新的任務空間、擷取自然搜尋結果（標題、網址、
摘要、發布日期），然後**關閉空間與分頁**。第一個成功回傳結果的引擎即為本次
搜尋的結果。

> **關於 Exa：** Exa 並非免金鑰，就連免費方案也需要帳號與 API Key。它在此
> 列為「有金鑰者才用」的選用引擎；免金鑰需求由上述其他引擎涵蓋。

## 需求

- 有 Plugin Manager 的 DSH（**Plugins** 頁面或 `plugin_manager` 工具）。
- 本機安裝 [ego-browser（ego lite）](https://github.com/citrolabs/ego-lite)
  （僅瀏覽器引擎需要）。
- 可連到你啟用的引擎網路。

執行檔搜尋順序：設定檔 `egoPath` → `$EGO_BROWSER_PATH` →
`~/.local/share/ego/active_version_dir/ego-browser.exe` → `PATH`。

## 安裝

**由 npm（建議）：** 在 DSH 的 **Plugins → Add plugin** 輸入：

```
dsh-ego-google-search
```

或直接叫 agent：「安裝插件 `dsh-ego-google-search@2.0.0`」。

**由 GitHub：** 改輸入 `github:liedwardtw/dsh-ego-google-search`（需 Git）。可用
`github:liedwardtw/dsh-ego-google-search#<commit-sha>` 鎖定版本。

**由複製專案：**

```sh
git clone https://github.com/liedwardtw/dsh-ego-google-search.git
```

再到 **Plugins → Add plugin → 本機目錄** 選擇該資料夾（絕對路徑）。

套件是純 JavaScript，唯一的依赖是 `@deepseek-ai/schemastery`（DSH 本身也在用
的 schema 函式庫，供即時設定表單使用）。沒有建置步驟或安裝腳本。

### 安裝後

- 立即生效，下一次 `web_search` 就走引擎優先鏈。
- 到 **Plugins → dsh-ego-google-search** 設定引擎優先順序與選項；变更在下次
  搜尋即生效，**不需重啟**。
- 官方 DeepSeek 服務仍保留，只變更預設值。

## 設定（Plugins 頁面）

設定卡片提供：

- **引擎優先順序** — ↑/↓ 調整順序、勾選框啟用／停用、**Add engine** 加入任一
  引擎（共 12 種）。第一個成功的引擎勝出，失敗自動往下一個。
- **語言（`hl`）**、**最大並行搜尋數**、**單引擎逾時**、**SearXNG 基底網址**。

預設順序：`google,bing,ddg,ddg-lite,bing-http,wikipedia,hn,npm`。

無頭環境也可在 `~/.dsh/profiles/<profile>/cordis.patch.yml` 設定：

```yaml
- id: web-search-ego-google
  name: 'dsh-ego-google-search'
  config:
    engineOrder: google,bing,ddg,wikipedia,hn,npm
    hl: zh-TW
    concurrency: 2
```

| 欄位 | 預設 | 說明 |
| --- | --- | --- |
| `engineOrder` | `google,bing,ddg,ddg-lite,bing-http,wikipedia,hn,npm` | 逗號分隔的優先順序；第一個成功者勝出 |
| `egoPath` | 自動偵測 | ego-browser 執行檔絕對路徑 |
| `concurrency` | `2` | 最大並行搜尋數，多出的排隊 |
| `timeoutMs` | `45000` | 單引擎逾時（低於工具層 60 秒上限） |
| `hl` | `zh-TW` | 傳給引擎的語言提示 |
| `searxngUrl` | 空 | 自建 SearXNG（需啟用 `format=json`）基底網址 |

需金鑰的引擎從環境變數 `EXA_API_KEY`／`BRAVE_API_KEY` 讀取，請勿寫入設定檔。

## 切回官方搜尋

- **暫時：** Settings → Web search → 選擇 DeepSeek 提供者。
- **永久：** 在 **Plugins** 移除此插件，或在 profile 的 `cordis.patch.yml`
  把 `web` 列的 `searchProvider` 改回 `deepseek-search-api`。

## 疑難排解

| 錯誤 | 意義／處理 |
| --- | --- |
| `EGO_NOT_FOUND` | 找不到 ego-browser；安裝 ego lite 或設定 `egoPath`。 |
| `GOOGLE_BLOCKED`／`EGO_BLOCKED` | 瀏覽器引擎出現 CAPTCHA／無結果；會自動跳過，由下一個引擎接手。想繼續用該引擎請在 ego-browser 手動過驗證。 |
| `EGO_SEARCH_TIMEOUT` | 引擎超過 `timeoutMs`；調高或檢查網路。 |
| `ALL_ENGINES_FAILED` | 所有引擎皆失敗；訊息列出各引擎的錯誤碼（`auth`、`botwall`、`quota`、`transient`、`invalid`）。 |
| Exa/Brave 出現 `auth` | 設定 `EXA_API_KEY`／`BRAVE_API_KEY`，或從優先鏈移除。 |

## 運作方式

只註冊一個 provider（`ego-google`）到 DSH 的 `ctx.web`。`search()` 依照
`engineOrder()` 逐一嘗試，回傳第一個有結果的引擎。瀏覽器引擎會以生成的 UTF-8
任務檔（查詢以 JSON 內嵌）啟動 `ego-browser nodejs`；任務開一個分頁、在頁面內
擷取結果、永遠 `task.finish({ keep: [] })` 關閉空間，並印出單行 JSON。HTTP
引擎用 `fetch` 搭配各引擎解析器與錯誤分類。內部佇列限制並行數；逾時與取消會
殺掉子程序；暫存檔每次用完即刪。設定欄位皆為 `.volatile()`，故設定頁變更可即時生效。

## 限制

- 並非所有引擎都回傳摘要／日期（網域 API 的結果會比通用搜尋引擎精簡）。
- 瀏覽器引擎比 API 慢（每次約數秒），且 SERP 選擇器可能在網站改版後失效。
- 公開 DDG HTML 端點會限速；ego-browser 的 DDG 較穩定。SearXNG JSON 需自建。
- `exa`、`brave` 如實需要 API Key — 沒有免金鑰的 Exa。

## 開發

測試與發行流程見 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 授權

[MIT](LICENSE)
