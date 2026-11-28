// Inspect the installed plugin's Config schema structure the way dsh-settings does:
// object dict -> per-field meta.volatile, and whether the whole form is editable.
const mod = await import('file:///C:/Users/liedw/.dsh/profiles/desktop/node_modules/dsh-ego-google-search/index.js')
const Config = mod.Config

const dict = Config.dict || {}
const rows = Object.entries(dict).map(([key, node]) => {
  const meta = (node && node.meta) || {}
  return {
    key,
    innerType: node && node.type,
    volatile: meta.volatile === true,
    hasDefault: meta.default !== undefined,
    desc: typeof meta.description === 'string' ? meta.description.slice(0, 40) : null,
  }
})

// resolve each field's current value (volatile refs unwrap via .get())
const values = {}
for (const [key, node] of Object.entries(dict)) {
  try {
    const v = node && typeof node.get === 'function' ? node.get() : node
    values[key] = typeof v === 'object' && v !== null && typeof v.get === 'function' ? v.get() : v
  } catch (e) { values[key] = 'ERR:' + e.message }
}

console.log('CONFIG_STRUCT:' + JSON.stringify({
  type: Config.type,
  fieldCount: rows.length,
  volatileCount: rows.filter((r) => r.volatile).length,
  rows,
  values,
}, null, 0))
