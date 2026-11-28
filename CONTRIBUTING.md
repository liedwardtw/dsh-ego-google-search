# Contributing

## Layout

| File | Role |
| --- | --- |
| `index.js` | DSH host plugin: exports the volatile `Config`, registers the `ego-google` provider on `ctx.web`, walks the engine chain with fallback |
| `engines.js` | Keyless/keyed HTTP engines (DDG Lite/HTML, Bing HTML, SearXNG, Wikipedia, HN, npm, Exa, Brave) with a failure taxonomy and parsers |
| `ego-task.mjs` | Task script executed inside `ego-browser nodejs`: per-engine in-page extractors (Google/Bing/DDG), closes the space in `finally` |
| `client.js` | Web-client settings card: engine priority reorder/enable, options form, writes through `ctx.configForms.get(ROW_NS).set()` |
| `cordis.patch.yml` | Bundle patch: inserts the plugin row and sets `web.searchProvider: ego-google` |
| `locale/*.json` | Plugin Manager display metadata (`meta.title` / `meta.description`) |
| `icon.svg` | Plugin icon (36×36, exported as `./icon`) |
| `test/` | Standalone tests and SERP probes (not shipped in the npm tarball) |

The host plugin intentionally imports **only** Node built-ins plus
`@deepseek-ai/schemastery` (declared as a real dependency, the same schema
library DSH uses) — keep it that way so it activates on any profile. Config
fields are `.volatile()` so the settings page edits apply live without a
restart. Configuration values are read through `val()` which unwraps both raw
values and Schemastery `Volatile` refs, so manual/mock use still works.

## Adding an engine

1. Add an id + `ENGINE_META` entry in `engines.js` (browser engines go in the
   `BROWSER_ENGINES` set in `index.js` and need an extractor + URL in
   `ego-task.mjs`; HTTP engines need a parser + URL in `httpSearch`).
2. Classify failures with one of `quota | auth | botwall | transient | invalid`
   so the chain skips them and tries the next engine.
3. Add the id to the `ENGINES` list in `client.js` and to `DEFAULT_ORDER` in both
   `index.js` and `client.js`.

## Testing

Requires ego-browser installed locally. From the workspace root:

```sh
node test/test-provider.mjs   # one real search through the default chain
node test/test-engines.mjs    # each HTTP/browser engine + priority fallback + all-fail
node test/smoke-client.mjs    # settings card: module shape, both slot seats, render tree
```

`smoke-client.mjs` needs no browser and no GUI session: it stubs React, the slot
service and the config-form controller, loads `client.js`, and prints the
registration keys plus the element tree the card produces. Use it after any
`client.js` change — it catches load-time and render-time errors that would
otherwise only show up as an empty settings page.

Note: `@deepseek-ai/schemastery` must resolve from the workspace for these
tests (in a dev checkout it is hoisted from the DSH profile's `node_modules`).

To check that no task spaces leak:

```sh
ego-browser nodejs -e "await import('file:///<abs-path>/test/probe-spaces.mjs')"
```

`test/probe-*.mjs` dump SERP DOM shapes — useful when a site changes its markup
and a selector needs updating.

## Publishing a release

The npm package name is `dsh-ego-google-search` (unscoped → public).

1. Bump `version` in `package.json` (keep it in sync across README install hints).
2. `npm pack --dry-run` — confirm the tarball contains only shipped files
   (`files[]` in `package.json`; `test/` and `verify/` must stay out; `client.js`
   and `engines.js` must be in).
3. Commit and push to GitHub.
4. `npm login` (if needed), then `npm publish --access public`. npm requires
   2FA (or a publish-capable granular token) for publishing.
5. Verify: `npm view dsh-ego-google-search version`, then install
   `dsh-ego-google-search` through DSH **Plugins → Add plugin**, open the
   plugin settings to confirm the card renders, and run a `web_search`.

GitHub installs (`github:liedwardtw/dsh-ego-google-search`) track the default branch, so
push before announcing a release. Remember to force-refresh npmmirror after a
publish (`PUT https://registry.npmmirror.com/-/package/dsh-ego-google-search/syncs`
with `{"force":true,"skipDependencies":true}`) — it otherwise serves stale
metadata.
