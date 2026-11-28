// Smoke-test client.js in a stub runtime: load the module, call the settings
// card component, and dump the produced element tree. Proves the bundle shape,
// slot registration and render path without needing the authenticated GUI.
import { readFileSync } from 'node:fs'

const captured = { def: null, registrations: [] }

// --- minimal React stub -------------------------------------------------
const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat() })
const React = {
  createElement: h,
  Fragment: 'Fragment',
  useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
  useRef: (v) => ({ current: v }),
  useSyncExternalStore: (_sub, snap) => snap(),
}
const requireStub = (name) => {
  if (name === 'react') return React
  if (name === 'react/jsx-runtime') return { jsx: h, jsxs: h, Fragment: 'Fragment' }
  throw new Error('unexpected require: ' + name)
}

globalThis.window = {
  __ModuleLoader__: {
    load: (def) => { captured.def = def },
  },
}

// --- config-form stub ---------------------------------------------------
const formValue = {
  engineOrder: 'google,bing,ddg,ddg-html,bing-http,wikipedia,hn,npm',
  hl: 'zh-TW',
  concurrency: 2,
  timeoutMs: 45000,
  egoPath: '',
  searxngUrl: '',
  exaKey: '',
  braveKey: '',
}
const formStub = {
  getSnapshot: () => ({ status: 'ready', value: { ...formValue }, base: { ...formValue }, user: {}, revision: 7, writable: true }),
  subscribe: () => () => {},
  set: async () => true,
  unset: async () => true,
  mutate: async () => true,
  dispose: () => {},
}

// --- ctx stub -----------------------------------------------------------
const ctx = {
  slots: {
    inject: (_owner, fn) => { fn() },
    register: (def, Comp) => { captured.registrations.push({ def, Comp }); return () => {} },
  },
  locale: { bind: () => (key) => '[' + key + ']', register: () => () => {} },
  configForms: { get: () => formStub, whileServed: (_ns, fn) => fn() },
  effect: (fn) => { fn() },
  get: () => undefined,
  logger: { info: () => {}, warn: () => {}, error: () => {} },
}

const src = readFileSync('C:/Users/liedw/.dsh/profiles/desktop/node_modules/dsh-ego-google-search/client.js', 'utf8')
new Function('window', 'globalThis', src)(globalThis.window, globalThis)

if (!captured.def) throw new Error('module did not call __ModuleLoader__.load')
const mod = captured.def.factory(requireStub)
if (typeof mod.apply !== 'function') throw new Error('factory returned no apply()')
mod.apply(ctx)

const out = {
  moduleId: captured.def.id,
  inject: mod.inject,
  registrations: captured.registrations.map((r) => ({ name: r.def.name, key: r.def.key ?? null, locale: r.def.locale ?? null })),
}

// Render each registered card (both row and bundle seats) and inspect the tree.
const render = (Comp, props) => {
  const el = Comp(props)
  const texts = []
  const types = []
  const walk = (n) => {
    if (n == null || n === false) return
    if (typeof n === 'string' || typeof n === 'number') { texts.push(String(n)); return }
    if (Array.isArray(n)) { n.forEach(walk); return }
    if (typeof n === 'object') {
      if (typeof n.type === 'string') types.push(n.type)
      if (typeof n.type === 'function') { walk(n.type(n.props)); return }
      Object.values(n.props || {}).forEach((v) => { if (typeof v === 'string' && v.length < 60) texts.push(v) })
      ;(n.children || []).forEach(walk)
    }
  }
  walk(el)
  return { elementTypes: [...new Set(types)], sample: texts.slice(0, 40) }
}

out.renders = captured.registrations.map((r) => {
  try {
    return { seat: r.def.key ? r.def.key : r.def.name, ...render(r.Comp, { view: 'page' }) }
  } catch (err) {
    return { seat: r.def.key || r.def.name, error: String(err && err.message) }
  }
})

console.log('CLIENT_SMOKE:' + JSON.stringify(out))
