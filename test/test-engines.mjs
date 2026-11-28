// v2 test: exercise individual engines + priority fallback.
// Run from workspace root: node test/test-engines.mjs
import { apply } from '../index.js'
import { httpSearch, ENGINE_IDS } from '../engines.js'

function provider(order) {
  let p
  apply({ web: { registerSearchProvider(x) { p = x; return () => {} } } }, { engineOrder: order })
  return p
}

async function timed(label, fn) {
  const t = Date.now()
  try { const r = await fn(); console.log(`OK  ${label} (${Date.now()-t}ms): ${r.length ?? r.sources?.length ?? '?'} results`); return r }
  catch (e) { console.log(`FAIL ${label} (${Date.now()-t}ms): [${e.code}] ${e.message}`); return null }
}

// 1) keyless HTTP engines individually
const query = 'duckduckgo browser'
for (const id of ['wikipedia', 'hn', 'npm']) {
  const r = await timed(`http:${id}`, () => httpSearch(id, query, 5, {}, 15000))
  if (r?.[0]) console.log('    e.g.', r[0].title, '|', r[0].url)
}

// 2) each browser engine via the provider (force order to just that engine)
for (const engine of ['google', 'bing', 'ddg']) {
  const p = provider(engine)
  const r = await timed(`browser:${engine}`, () => p.search({ query: 'DeepSeek Harness plugin', maxResults: 5 }, undefined))
  if (r?.sources?.[0]) console.log('    e.g.', r.sources[0].title)
}

// 3) priority fallback: first engine has no key -> must fall through to Wikipedia
const fallback = provider('exa,wikipedia')   // exa requires a key; should skip => wikipedia wins
const r = await timed('fallback:exa->wikipedia', () => fallback.search({ query: 'telegram app', maxResults: 4 }, undefined))
if (r?.sources?.[0]) console.log('    landed on:', r.sources[0].title)

// 4) all-fail error should aggregate attempt codes
const allfail = provider('exa,brave')
await timed('all-fail (expect failure)', () => allfail.search({ query: 'x', maxResults: 3 }, undefined))
