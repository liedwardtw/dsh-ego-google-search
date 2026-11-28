/**
 * Keyless / low-key search backends for dsh-ego-google-search.
 *
 * Every engine exposes search(query, opts) -> Promise<WebSearchSource[]>.
 * Failures are thrown as Errors carrying a `.code` from the fallback taxonomy:
 *   quota | auth | botwall | transient | invalid
 * The provider (index.js) uses that code to decide whether to try the next
 * engine in the configured priority list.
 */
import { Buffer } from 'node:buffer'

const UA = 'dsh-ego-google-search/2.1 (+https://github.com/liedwardtw/dsh-ego-google-search)'

export function classified(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function decodeEntities(s) {
  return String(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#x2F;/gi, '/').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, ' ')
}

function stripTags(s) {
  return decodeEntities(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function cap(s, n = 600) {
  const v = stripTags(s)
  return v.length > n ? v.slice(0, n) + '…' : v
}

function unwrapDdg(href) {
  try {
    const u = new URL(decodeEntities(href), 'https://duckduckgo.com')
    const uddg = u.searchParams.get('uddg')
    return uddg ? decodeURIComponent(uddg) : (href.startsWith('http') ? href : null)
  } catch { return null }
}

function decodeBing(href) {
  try {
    const u = new URL(decodeEntities(href), 'https://www.bing.com')
    const raw = u.searchParams.get('u')
    if (raw && raw.startsWith('a1')) return Buffer.from(raw.slice(2), 'base64url').toString('utf8')
    return href.startsWith('http') ? href : null
  } catch { return null }
}

async function request(url, { timeoutMs = 12000, headers = {} } = {}) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', ...headers } })
    const text = await res.text()
    if (res.status === 401 || res.status === 403) throw classified('auth', `HTTP ${res.status}`)
    if (res.status === 402) throw classified('quota', 'HTTP 402')
    if (res.status === 429 || res.status === 202) throw classified('botwall', `HTTP ${res.status} (rate limit)`)
    if (res.status >= 500) throw classified('transient', `HTTP ${res.status}`)
    if (!res.ok) throw classified('invalid', `HTTP ${res.status}`)
    return { text, url: res.url }
  } catch (e) {
    if (e.code) throw e
    if (e.name === 'AbortError') throw classified('transient', 'timeout')
    throw classified('transient', e.message)
  } finally { clearTimeout(timer) }
}

function dedupe(sources) {
  const seen = new Set(); const out = []
  for (const s of sources) {
    if (!s || !s.url || seen.has(s.url)) continue
    seen.add(s.url); out.push(s)
  }
  return out
}

function assertResults(sources, label) {
  if (!sources.length) throw classified('invalid', `${label}: no results parsed`)
  return sources
}

function json(text, label) {
  try { return JSON.parse(text) } catch { throw classified('invalid', `${label}: invalid JSON`) }
}

// ---- HTML SERP engines ----------------------------------------------------

function parseDdgLite(html) {
  if (/anomaly|captcha|unusual traffic|bot detected/i.test(html)) throw classified('botwall', 'DDG challenge')
  const out = []
  const re = /<a[^>]*class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]{0,1200}?<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/gi
  let m
  while ((m = re.exec(html)) && out.length < 30) {
    const url = unwrapDdg(m[1])
    if (url) out.push({ url, title: cap(m[2], 200), snippet: cap(m[3]) })
  }
  return out
}

function parseDdgHtml(html) {
  if (/anomaly|captcha|unusual traffic|bot detected/i.test(html)) throw classified('botwall', 'DDG challenge')
  const out = []
  const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]{0,2500}?<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi
  let m
  while ((m = re.exec(html)) && out.length < 30) {
    const url = unwrapDdg(m[1])
    if (url) out.push({ url, title: cap(m[2], 200), snippet: cap(m[3]) })
  }
  return out
}

function parseBingHtml(html) {
  if (/captcha|verify you are human|unusual traffic/i.test(html)) throw classified('botwall', 'Bing challenge')
  const out = []
  const blocks = html.match(/<li class="b_algo"[\s\S]{0,6000}?<\/li>/gi) || []
  for (const block of blocks) {
    const h2 = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!h2) continue
    const url = decodeBing(h2[1])
    if (!url) continue
    const capM = block.match(/<p[^>]*class="b_(?:caption|paractl)"[^>]*>([\s\S]*?)<\/p>/i) || block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
    out.push({ url, title: cap(h2[2], 200), snippet: capM ? cap(capM[1]) : undefined })
    if (out.length >= 30) break
  }
  return out
}

// ---- JSON engines --------------------------------------------------------

function parseWikipedia(text) {
  const data = json(text, 'wikipedia')
  const rows = data?.query?.search || []
  return rows.map((r) => ({
    url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(r.title).replace(/ /g, '_')),
    title: r.title,
    snippet: cap(r.snippet || ''),
    publishedAt: r.timestamp ? new Date(r.timestamp).toISOString().slice(0, 10) : undefined,
  }))
}

function parseHn(text) {
  const data = json(text, 'hackernews')
  return (data?.hits || []).map((h) => ({
    url: h.url || `https://news.ycombinator.com/item?id=${h.story_id}`,
    title: h.title || h.story_title || '(untitled)',
    snippet: cap(`${h.points || 0} points · ${h.num_comments || 0} comments`),
    publishedAt: h.created_at ? String(h.created_at).slice(0, 10) : undefined,
  }))
}

function parseNpm(text) {
  const data = json(text, 'npm')
  return (data?.objects || []).map(({ package: p }) => ({
    url: `https://www.npmjs.com/package/${encodeURIComponent(p.name)}`,
    title: `${p.name}@${p.version}`,
    snippet: cap(p.description || ''),
    publishedAt: p.date ? String(p.date).slice(0, 10) : undefined,
  }))
}

function parseSearxng(text) {
  const data = json(text, 'searxng')
  return (data?.results || []).map((r) => ({
    url: r.url, title: r.title, snippet: cap(r.content || ''),
    publishedAt: r.publishedDate ? String(r.publishedDate).slice(0, 10) : undefined,
  }))
}

function parseExa(text) {
  const data = json(text, 'exa')
  if (data.error || data.detail) throw classified('auth', 'Exa: ' + (data.error?.message || data.detail))
  return (data.results || []).map((r) => ({ url: r.url, title: r.title, snippet: cap(r.text || r.highlights?.join(' ') || '') }))
}

function parseBrave(text) {
  const data = json(text, 'brave')
  if (data.error) throw classified('auth', 'Brave: ' + (data.error.message || data.error))
  return (data.web?.results || []).map((r) => ({ url: r.url, title: r.title, snippet: cap(r.description || '') }))
}

// ---- Engine registry -----------------------------------------------------

export const ENGINE_IDS = [
  'google', 'bing', 'ddg',                // ego-browser (browser-only; reliable)
  'ddg-lite', 'ddg-html', 'bing-http',    // keyless direct HTTP SERP (fragile)
  'searxng',                              // self-hosted keyless JSON
  'wikipedia', 'hn', 'npm',               // keyless domain APIs
  'exa', 'brave',                         // keyed JSON APIs (honest about keys)
]

export const ENGINE_META = {
  google: { label: 'Google (ego-browser)', kind: 'browser', key: false },
  bing: { label: 'Bing (ego-browser)', kind: 'browser', key: false },
  ddg: { label: 'DuckDuckGo (ego-browser)', kind: 'browser', key: false },
  'ddg-lite': { label: 'DuckDuckGo Lite (HTTP)', kind: 'http', key: false },
  'ddg-html': { label: 'DuckDuckGo HTML (HTTP)', kind: 'http', key: false },
  'bing-http': { label: 'Bing HTML (HTTP)', kind: 'http', key: false },
  searxng: { label: 'SearXNG (self-host JSON)', kind: 'http', key: false },
  wikipedia: { label: 'Wikipedia (keyless API)', kind: 'http', key: false },
  hn: { label: 'Hacker News (keyless API)', kind: 'http', key: false },
  npm: { label: 'npm registry (keyless API)', kind: 'http', key: false },
  exa: { label: 'Exa (API key required)', kind: 'http', key: true },
  brave: { label: 'Brave Search (API key required)', kind: 'http', key: true },
}

/**
 * Run one HTTP engine. `config` supplies searxngUrl / exaKey / braveKey.
 * Returns deduped WebSearchSource[]; throws a classified error on failure.
 */
export async function httpSearch(id, query, maxResults, config, timeoutMs) {
  const q = encodeURIComponent(query)
  let url, parser, headers
  switch (id) {
    case 'ddg-lite': url = `https://lite.duckduckgo.com/lite/?q=${q}`; parser = parseDdgLite; break
    case 'ddg-html': url = `https://html.duckduckgo.com/html/?q=${q}`; parser = parseDdgHtml; break
    case 'bing-http': url = `https://www.bing.com/search?q=${q}&count=20&setlang=zh-TW`; parser = parseBingHtml; break
    case 'wikipedia': url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&format=json&srlimit=20&origin=*&maxlag=5`; parser = parseWikipedia; break
    case 'hn': url = `https://hn.algolia.com/api/v1/search?query=${q}&hitsPerPage=20&tags=story`; parser = parseHn; break
    case 'npm': url = `https://registry.npmjs.org/-/v1/search?text=${q}&size=20`; parser = parseNpm; break
    case 'searxng': {
      const base = String(config.searxngUrl || '').trim().replace(/\/$/, '')
      if (!base) throw classified('auth', 'searxngUrl is not configured')
      url = `${base}/search?q=${q}&format=json&language=${encodeURIComponent(config.hl || 'zh-TW')}`
      parser = parseSearxng
      headers = { 'x-forwarded-for': '127.0.0.1' }
      break
    }
    case 'exa': {
      if (!config.exaKey) throw classified('auth', 'Exa API key is not configured')
      const res = await fetch('https://api.exa.ai/search', {
        method: 'POST', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', 'x-api-key': config.exaKey },
        body: JSON.stringify({ query, numResults: maxResults || 8, type: 'auto', contents: { text: true } }),
      })
      const text = await res.text()
      return assertResults(dedupe(parseExa(text)), 'exa').slice(0, maxResults || 10)
    }
    case 'brave': {
      if (!config.braveKey) throw classified('auth', 'Brave API key is not configured')
      const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${q}&count=${maxResults || 10}`, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: 'application/json', 'x-subscription-token': config.braveKey },
      })
      const text = await res.text()
      return assertResults(dedupe(parseBrave(text)), 'brave').slice(0, maxResults || 10)
    }
    default: throw classified('invalid', `unknown HTTP engine: ${id}`)
  }
  const { text } = await request(url, { timeoutMs, headers })
  return assertResults(dedupe(parser(text)), id).slice(0, maxResults || 10)
}
