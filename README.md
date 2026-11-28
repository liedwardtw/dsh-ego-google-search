# dsh-ego-google-search

[![npm version](https://img.shields.io/npm/v/dsh-ego-google-search)](https://www.npmjs.com/package/dsh-ego-google-search)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Multi-engine web search for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Google, Bing and DuckDuckGo run in your own browser; keyless APIs take over when a site blocks you.**

[繁體中文說明](README.zh-TW.md)

This plugin replaces the default `web_search` provider with an ordered engine
chain. For each search it walks your configured priority list and returns the
first engine that succeeds:

| Engine | How | Key needed? |
| --- | --- | --- |
| `google`, `bing`, `ddg` | your local [ego-browser (ego lite)](https://github.com/citrolabs/ego-lite) | No |
| `ddg-lite`, `ddg-html`, `bing-http` | direct HTTP scraping | No (fragile: may be rate-limited) |
| `searxng` | your own SearXNG instance with `format=json` | No |
| `wikipedia`, `hn`, `npm` | their public APIs | No |
| `exa`, `brave` | official JSON APIs | **Yes** (`EXA_API_KEY` / `BRAVE_API_KEY`) |

Google/Bing/DuckDuckGo each open a fresh, isolated ego-browser task space,
extract the organic results (title, URL, snippet, publish date), then **close
the space and its tabs**. If a browser engine shows a CAPTCHA or returns
nothing, the provider automatically falls through to the next engine in your
list — so a Google block no longer fails the search.

> **About Exa:** Exa is *not* keyless. It requires an account and an API key even
> on its free tier. It is included here as an optional engine for people who
> have a key; no-API-key needs are covered by the keyless engines above.

## Requirements

- **DeepSeek Harness** with the Plugin Manager (**Plugins** page or the
  `plugin_manager` tool).
- **[ego-browser (ego lite)](https://github.com/citrolabs/ego-lite)** installed
  on the same machine (only needed for the browser engines).
- A network that can reach the engines you enable.

The plugin finds the ego-browser executable in this order: configured
`egoPath` → `$EGO_BROWSER_PATH` →
`~/.local/share/ego/active_version_dir/ego-browser.exe` → `PATH`.

## Install

**From npm (recommended):** in DSH open **Plugins → Add plugin** and paste:

```
dsh-ego-google-search
```

or tell your agent: *“install the plugin bundle `dsh-ego-google-search@2.0.0`”*.

**From GitHub:** paste `github:liedwardtw/dsh-ego-google-search` instead (requires Git).
Pin an exact revision with `github:liedwardtw/dsh-ego-google-search#<commit-sha>`.

**From a clone:**

```sh
git clone https://github.com/liedwardtw/dsh-ego-google-search.git
```

then **Plugins → Add plugin → local directory** and pick the cloned folder
(absolute path). A local-directory install links the checkout — restart DSH to
load new code after `git pull`.

The package ships plain JavaScript; its only dependency is `@deepseek-ai/schemastery`
(the same schema library DSH itself uses) for the live settings form. No build
step and no install scripts.

### After installing

- The provider is live immediately — the next `web_search` call uses your
  engine chain.
- Open **Plugins → dsh-ego-google-search** to set the engine priority and
  options. Changes apply to the next search without restarting DSH.
- The official DeepSeek providers stay installed; this bundle only changes the
  default.

## Configuration (Plugins page)

The plugin's settings card gives you:

- **Engine priority** — reorder with ↑/↓, enable/disable with the checkbox,
  add any of the 12 engines with **Add engine**. The first engine to return
  results wins; failures fall through to the next.
- **Language (`hl`)**, **max concurrent searches**, **per-engine timeout**, and
  the **SearXNG base URL**.

Default order: `google,bing,ddg,ddg-lite,bing-http,wikipedia,hn,npm`.

For headless setups you can also set values in the profile's
`cordis.patch.yml` (`~/.dsh/profiles/<profile>/cordis.patch.yml`):

```yaml
- id: web-search-ego-google
  name: 'dsh-ego-google-search'
  config:
    engineOrder: google,bing,ddg,wikipedia,hn,npm
    hl: en
    concurrency: 2
```

| Key | Default | Description |
| --- | --- | --- |
| `engineOrder` | `google,bing,ddg,ddg-lite,bing-http,wikipedia,hn,npm` | Comma-separated priority; first success wins |
| `egoPath` | auto-detect | Absolute path to the ego-browser executable |
| `concurrency` | `2` | Max simultaneous searches; extra queries queue |
| `timeoutMs` | `45000` | Per-engine budget (below the tool layer's 60 s limit) |
| `hl` | `zh-TW` | Language hint sent to engines |
| `searxngUrl` | empty | Base URL of a self-hosted SearXNG with `format=json` |

API-key engines read `EXA_API_KEY` / `BRAVE_API_KEY` from the process
environment. Keep them out of config files.

## Switching back to the official search

- **Temporarily:** Settings → Web search → pick a DeepSeek provider.
- **Permanently:** remove this bundle in **Plugins**, or override the `web`
  row in your profile's `cordis.patch.yml` with
  `searchProvider: deepseek-search-api`.

## Troubleshooting

| Error | Meaning / fix |
| --- | --- |
| `EGO_NOT_FOUND` | ego-browser not found. Install ego lite or set `egoPath`. |
| `GOOGLE_BLOCKED` / `EGO_BLOCKED` | A browser engine served a CAPTCHA / no results. It is skipped; the next engine handles the query. Pass the check manually in ego-browser to keep using that engine. |
| `EGO_SEARCH_TIMEOUT` | An engine exceeded `timeoutMs`. Raise the budget or check the network. |
| `ALL_ENGINES_FAILED` | Every enabled engine failed; the message lists each engine's failure code (`auth`, `botwall`, `quota`, `transient`, `invalid`). |
| `auth` on Exa/Brave | Set `EXA_API_KEY` / `BRAVE_API_KEY`, or drop those engines from the priority list. |

## How it works

One provider id (`ego-google`) is registered on DSH's `ctx.web` seam. Its
`search()` walks `engineOrder()` and returns the first engine that yields
sources. Browser engines spawn `ego-browser nodejs` with a generated UTF-8 task
file (query inlined as JSON); the task opens one tab, extracts results in-page,
always closes its task space (`task.finish({ keep: [] })`), and prints one JSON
payload. HTTP engines use `fetch` with per-engine parsers and a failure
taxonomy. An internal lane limiter caps concurrent browser tasks; timeouts and
cancellation kill the child; temp scripts are deleted after every run. Config
fields are `.volatile()` so the settings page edits apply live.

## Limitations

- Only some engines return snippets/dates (Wikipedia, HN, npm, browser SERPs);
  a domain API falling back may give narrower results than a general engine.
- Browser engines are slower than an API (typically a few seconds per search)
  and their SERP selectors can break after a site redesign.
- Public DDG HTML endpoints rate-limit; the ego-browser DDG engine is more
  reliable. SearXNG JSON needs a self-hosted instance.
- API-key engines (`exa`, `brave`) are honest about needing a key — there is no
  keyless Exa.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for running the tests and publishing.

## License

[MIT](LICENSE)
