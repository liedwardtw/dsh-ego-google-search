// dsh-ego-google-search v2 — multi-engine web search for DeepSeek Harness.
//
// One provider id (`ego-google`) registered on ctx.web whose search() walks a
// configurable, ordered engine chain and returns the first success. Browser
// engines (Google / Bing / DuckDuckGo) run through the local ego-browser and
// always close their task space; keyless HTTP engines run through Node fetch.
//
// Config fields are `.volatile()` so the Plugins settings page renders them
// live (no restart). Host imports are limited to schemastery, declared as a
// real dependency so it resolves in every profile.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'
import { httpSearch, ENGINE_META } from './engines.js'

export const name = 'ego-google-search'
export const inject = ['web']

const HERE = fileURLToPath(new URL('.', import.meta.url))
const MARKER = 'DSH_EGO_SEARCH_RESULT:'
const BROWSER_ENGINES = new Set(['google', 'bing', 'ddg'])
const DEFAULT_ORDER = 'google,bing,ddg,ddg-lite,bing-http,wikipedia,hn,npm'

/**
 * Live-editable configuration. Every field is volatile so dsh-settings
 * includes it in the describes() form and changes apply to the next search.
 */
export const Config = z.object({
  engineOrder: z.string().default(DEFAULT_ORDER).volatile()
    .description('Comma-separated engine priority. The first engine that returns results wins; failures fall through to the next.'),
  hl: z.string().default('zh-TW').volatile()
    .description('Language hint sent to the search engines (e.g. zh-TW, en-US).'),
  concurrency: z.number().default(2).volatile()
    .description('Maximum number of simultaneous searches (the tool layer may fire several queries at once).'),
  timeoutMs: z.number().default(45000).volatile()
    .description('Per-engine timeout in milliseconds.'),
  egoPath: z.string().default('').volatile()
    .description('Path to ego-browser.exe. Empty = auto-detect from EGO_BROWSER_PATH, the default install path, or PATH.'),
  searxngUrl: z.string().default('').volatile()
    .description('Base URL of a self-hosted SearXNG with format=json enabled (e.g. http://127.0.0.1:8080). Empty disables the searxng engine.'),
})

/** Read a field that may be a Schemastery Volatile wrapper or a plain value. */
function val(v, fallback) {
  if (v === undefined || v === null) return fallback
  if (typeof v === 'object' && typeof v.get === 'function') {
    const got = v.get()
    return got === undefined || got === null ? fallback : got
  }
  return v
}

/** Resolve the ego-browser executable: config → env → default install path → PATH. */
function resolveEgoPath(configured) {
  const candidates = []
  if (typeof configured === 'string' && configured.trim() !== '') candidates.push(configured.trim())
  if (process.env.EGO_BROWSER_PATH) candidates.push(process.env.EGO_BROWSER_PATH)
  candidates.push(join(homedir(), '.local', 'share', 'ego', 'active_version_dir', 'ego-browser.exe'))
  const exeNames = process.platform === 'win32' ? ['ego-browser.exe', 'ego-browser.cmd'] : ['ego-browser']
  for (const dir of (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':')) {
    if (!dir) continue
    for (const exe of exeNames) candidates.push(join(dir.replace(/^"|"$/g, ''), exe))
  }
  for (const candidate of candidates) {
    try { if (existsSync(candidate)) return candidate } catch {}
  }
  return undefined
}

const abortError = () => Object.assign(new Error('web search cancelled'), { code: 'WEB_SEARCH_CANCELLED' })

function fail(code, message) { return Object.assign(new Error(message), { code }) }

export function apply(ctx, config) {
  // Normalize live values once per call; volatile refs are read again below.
  const cfg = {
    hl: val(config?.hl, 'zh-TW'),
    concurrency: val(config?.concurrency, 2),
    timeoutMs: val(config?.timeoutMs, 45000),
    egoPath: val(config?.egoPath, ''),
    searxngUrl: val(config?.searxngUrl, ''),
  }
  const num = (v, d, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.floor(v), lo), hi) : d)
  const concurrency = num(cfg.concurrency, 2, 1, 8)
  const timeoutMs = num(cfg.timeoutMs, 45000, 5000, 300000)
  const template = readFileSync(join(HERE, 'ego-task.mjs'), 'utf8')
  const workDir = join(tmpdir(), 'dsh-ego-google-search')

  // Lane limiter: dsh-tool-web fires multi-query searches concurrently.
  let active = 0
  const queue = []
  const pump = () => {
    while (active < concurrency && queue.length > 0) { const next = queue.shift(); active += 1; next() }
  }
  const acquire = (signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return }
    const entry = () => { signal?.removeEventListener('abort', onAbort); resolve() }
    const onAbort = () => { const i = queue.indexOf(entry); if (i >= 0) queue.splice(i, 1); reject(abortError()) }
    signal?.addEventListener('abort', onAbort, { once: true })
    queue.push(entry)
    pump()
  })
  const release = () => { active -= 1; pump() }

  /** Spawn one ego-browser task for a single browser engine. */
  function runEgoTask(egoPath, request, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(abortError()); return }
      const id = randomUUID()
      let scriptPath
      try {
        mkdirSync(workDir, { recursive: true })
        scriptPath = join(workDir, `task-${id}.mjs`)
        const inlined = template.replace(
          /^const REQUEST = .*$/m,
          `const REQUEST = ${JSON.stringify({
            query: request.query,
            maxResults: request.maxResults ?? 10,
            hl: cfg.hl,
            engine: request.engine,
            id,
          })};`,
        )
        writeFileSync(scriptPath, inlined, 'utf8')
      } catch (error) {
        reject(fail('EGO_TASK_FAILED', `cannot prepare ego task: ${error.message}`))
        return
      }
      const cleanup = () => { try { rmSync(scriptPath, { force: true }) } catch {} }
      const fileUrl = 'file:///' + scriptPath.replace(/\\/g, '/')
      const child = spawn(egoPath, ['nodejs', '-e', `await import('${fileUrl}')`], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      let settled = false
      const finish = (fn, arg) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        cleanup()
        fn(arg)
      }
      const killChild = () => {
        if (process.platform === 'win32' && child.pid) {
          try { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }) } catch {}
        }
        try { child.kill() } catch {}
      }
      const onAbort = () => { killChild(); finish(reject, abortError()) }
      const timer = setTimeout(() => {
        killChild()
        finish(reject, fail('EGO_SEARCH_TIMEOUT', `ego-browser search timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      signal?.addEventListener('abort', onAbort, { once: true })
      child.stdout.on('data', (d) => { stdout += d.toString('utf8'); if (stdout.length > 4_000_000) stdout = stdout.slice(-2_000_000) })
      child.stderr.on('data', (d) => { stderr += d.toString('utf8'); if (stderr.length > 200_000) stderr = stderr.slice(-100_000) })
      child.on('error', (error) => finish(reject, fail('EGO_TASK_FAILED', `cannot launch ego-browser: ${error.message}`)))
      child.on('close', (code) => {
        // ego-browser routes script console.log to stderr; scan both streams.
        const combined = stdout + '\n' + stderr
        const markerAt = combined.lastIndexOf(MARKER)
        if (markerAt >= 0) {
          const line = combined.slice(markerAt + MARKER.length).split('\n')[0].trim()
          try {
            const payload = JSON.parse(line)
            if (payload.ok) { finish(resolve, payload); return }
            finish(reject, fail(payload.code || 'EGO_TASK_FAILED', payload.message || 'ego task failed'))
            return
          } catch {}
        }
        const tail = (stderr || stdout).trim().split('\n').slice(-6).join('\n')
        finish(reject, fail('EGO_TASK_FAILED', `ego-browser exited (code ${code}) without a search result${tail ? `: ${tail}` : ''}`))
      })
    })
  }

  /** Current ordered engine list, validated against the known registry. */
  function engineOrder() {
    const raw = val(config?.engineOrder, DEFAULT_ORDER)
    const ids = String(raw || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    const seen = new Set(); const out = []
    for (const id of ids) {
      if (!ENGINE_META[id] || seen.has(id)) continue
      seen.add(id); out.push(id)
    }
    return out.length ? out : DEFAULT_ORDER.split(',')
  }

  /** Try one engine; normalize its outcome to a WebSearchResult. */
  async function tryEngine(id, request, signal) {
    if (signal?.aborted) throw abortError()
    let sources
    if (BROWSER_ENGINES.has(id)) {
      const egoPath = resolveEgoPath(val(config?.egoPath, cfg.egoPath))
      if (!egoPath) throw fail('EGO_NOT_FOUND', 'ego-browser not found; install ego lite or set egoPath')
      await acquire(signal)
      try {
        const payload = await runEgoTask(egoPath, { ...request, engine: id }, signal)
        sources = payload.sources || []
      } finally { release() }
    } else {
      const httpConfig = {
        searxngUrl: val(config?.searxngUrl, cfg.searxngUrl),
        exaKey: process.env.EXA_API_KEY || '',
        braveKey: process.env.BRAVE_API_KEY || '',
        hl: val(config?.hl, cfg.hl),
      }
      sources = await httpSearch(id, request.query, request.maxResults ?? 10, httpConfig, timeoutMs)
    }
    if (!sources.length) throw fail('invalid', `${id}: no results`)
    const max = request.maxResults ?? 10
    const kept = sources.slice(0, max)
    return { sources: kept, truncated: sources.length > kept.length }
  }

  ctx.web.registerSearchProvider({
    id: 'ego-google',
    title: 'Multi-engine (ego-browser + keyless APIs)',
    description: {
      en: 'Ordered, automatically falling-back web search: Google/Bing/DuckDuckGo via the local ego-browser plus keyless HTTP engines. Set the engine priority in this plugin’s settings. Browser tabs are closed afterwards.',
      zh: '依優先順序自動備援的多引擎搜尋：Google／Bing／DuckDuckGo 透過本機 ego-browser，另含免金鑰 HTTP 引擎。請在此外掛設定頁調整優先順序，完成後會關閉分頁。',
      'zh-tw': '依優先順序自動備援的多引擎搜尋：Google／Bing／DuckDuckGo 透過本機 ego-browser，另含免金鑰 HTTP 引擎。請此外掛設定頁調整優先順序，完成後會關閉分頁。',
    },
    // Cheap, offline: at least one keyless HTTP engine is always usable.
    available: () => true,
    async search(request, signal) {
      const order = engineOrder()
      const attempts = []
      for (const id of order) {
        try {
          return await tryEngine(id, request, signal)
        } catch (error) {
          if (error?.code === 'WEB_SEARCH_CANCELLED' || signal?.aborted) throw error
          attempts.push(`${id}: ${error?.code || 'error'} ${error?.message || ''}`.trim())
        }
      }
      throw fail('ALL_ENGINES_FAILED', `all search engines failed — ${attempts.join(' | ')}`)
    },
  })
}
