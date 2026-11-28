/**
 * dsh-ego-google-search — browser settings card.
 * Loaded by the DSH web client through window.__ModuleLoader__.
 *
 * Gives the user a live-editable engine priority list (up/down reorder +
 * per-engine enable/disable) plus the engine options, wired to the Host config
 * form so changes apply to the next search with no restart.
 */
window.__ModuleLoader__.load({ id: 'dsh-ego-google-search', factory: (require) => {
  var React = require('react');
  var e = React.createElement;

  var NS = 'dsh-ego-search-settings';
  var ROW_NS = 'web-search-ego-google';
  var PACKAGE = 'dsh-ego-google-search';

  var ENGINES = [
    { id: 'google', label: 'Google', free: true },
    { id: 'bing', label: 'Bing', free: true },
    { id: 'ddg', label: 'DuckDuckGo', free: true },
    { id: 'ddg-lite', label: 'DuckDuckGo Lite (HTTP)', free: true },
    { id: 'ddg-html', label: 'DuckDuckGo HTML (HTTP)', free: true },
    { id: 'bing-http', label: 'Bing HTML (HTTP)', free: true },
    { id: 'searxng', label: 'SearXNG (self-host)', free: true },
    { id: 'wikipedia', label: 'Wikipedia', free: true },
    { id: 'hn', label: 'Hacker News', free: true },
    { id: 'npm', label: 'npm registry', free: true },
    { id: 'exa', label: 'Exa (needs API key)', free: false },
    { id: 'brave', label: 'Brave (needs API key)', free: false },
  ];
  var DEFAULT_ORDER = 'google,bing,ddg,ddg-lite,bing-http,wikipedia,hn,npm';
  var byId = {};
  ENGINES.forEach(function (x) { byId[x.id] = x; });

  // register(ns, dict) requires a baseline {zh, en}. 'zh-TW' is registered
  // separately below for clients that select that locale.
  var dict = {
    zh: {
      title: '多引擎網路搜尋',
      summary: '設定引擎優先順序；Google／Bing／DuckDuckGo 由本機 ego-browser 執行，失敗時接著使用免金鑰 HTTP 引擎。',
      priority: '引擎優先順序（第一個成功的優先）',
      hint: '用 ↑ / ↓ 調整順序，勾選方塊停用；點下方引擎可重新加入。',
      available: '可加入的引擎',
      saved: '已儲存',
      save: '儲存設定',
      saving: '儲存中…',
      fail: '儲存失敗',
      readonly: '此設定由設定檔固定，無法在此修改。',
      hl: '語言 (hl)',
      concurrency: '最大並行搜尋數',
      timeout: '單一引擎逾時（毫秒）',
      searxng: 'SearXNG 基底網址（需啟用 JSON）',
      notLoaded: '設定載入中…',
    },
    en: {
      title: 'Multi-engine web search',
      summary: 'Set engine priority, then Google/Bing/DuckDuckGo run in your local ego-browser; keyless HTTP engines follow on failure.',
      priority: 'Engine priority (first that succeeds wins)',
      hint: 'Use ↑ / ↓ to reorder, the checkbox to disable. Click an engine below to re-enable it.',
      available: 'Available engines',
      saved: 'Saved',
      save: 'Save settings',
      saving: 'Saving…',
      fail: 'Save failed',
      readonly: 'Pinned in configuration; not editable here.',
      hl: 'Language (hl)',
      concurrency: 'Max concurrent searches',
      timeout: 'Per-engine timeout (ms)',
      searxng: 'SearXNG base URL (JSON enabled)',
      notLoaded: 'Settings are loading…',
    },
  };

  var inputStyle = {
    fontFamily: 'inherit', fontSize: 13, lineHeight: '20px', padding: '5px 9px',
    borderRadius: 7, border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.4))',
    background: 'var(--dsw-alias-bg, transparent)', color: 'inherit', width: '100%', boxSizing: 'border-box',
  };
  var btnStyle = {
    fontFamily: 'inherit', fontSize: 12, lineHeight: '18px', padding: '2px 9px',
    borderRadius: 6, border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.4))',
    background: 'transparent', color: 'inherit', cursor: 'pointer',
  };
  var chipStyle = {
    fontFamily: 'inherit', fontSize: 11, lineHeight: '17px', padding: '2px 8px',
    borderRadius: 999, border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.4))',
    background: 'transparent', color: 'inherit', cursor: 'pointer',
  };
  var primaryStyle = {
    fontFamily: 'inherit', fontSize: 13, lineHeight: '20px', padding: '7px 16px',
    borderRadius: 8, border: '1px solid var(--dsw-alias-accent, rgba(59,130,246,0.6))',
    background: 'var(--dsw-alias-accent-bg, rgba(59,130,246,0.14))', color: 'inherit', cursor: 'pointer',
  };

  function parseOrder(raw) {
    var ids = String(raw || DEFAULT_ORDER).split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(function (x) { return !!byId[x]; });
    return ids.length ? ids : DEFAULT_ORDER.split(',');
  }

  function Card(props) {
    var form = props.form;
    var t = props.t;
    // Subscribe to the Host config mirror so external edits / saves re-render.
    var snapshot = form
      ? React.useSyncExternalStore(
          function (cb) { return form.subscribe(cb); },
          function () { return form.getSnapshot(); },
          function () { return form.getSnapshot(); },
        )
      : null;
    var value = (snapshot && snapshot.value) || {};

    // Local draft state (only form.mutate on Save writes to the Host).
    var orderState = React.useState(function () { return parseOrder(value.engineOrder); });
    var hlState = React.useState(value.hl === undefined ? 'zh-TW' : String(value.hl));
    var conState = React.useState(value.concurrency === undefined ? 2 : Number(value.concurrency));
    var timeState = React.useState(value.timeoutMs === undefined ? 45000 : Number(value.timeoutMs));
    var searxState = React.useState(value.searxngUrl === undefined ? '' : String(value.searxngUrl));
    var statusState = React.useState('');
    var dirtyRef = React.useRef(false);

    // Re-sync the draft from the Host ONLY while it is clean, so an external
    // save (or our own save's revision bump) cannot clobber unsaved edits.
    var hostSig = [
      value.engineOrder, value.hl, value.concurrency, value.timeoutMs, value.searxngUrl,
      snapshot && snapshot.revision, snapshot && snapshot.status,
    ].join('|');
    React.useEffect(function () {
      if (dirtyRef.current) return;
      if (!snapshot || snapshot.status !== 'ready') return;
      orderState[1](parseOrder(value.engineOrder));
      hlState[1](value.hl === undefined ? 'zh-TW' : String(value.hl));
      conState[1](value.concurrency === undefined ? 2 : Number(value.concurrency));
      timeState[1](value.timeoutMs === undefined ? 45000 : Number(value.timeoutMs));
      searxState[1](value.searxngUrl === undefined ? '' : String(value.searxngUrl));
    }, [hostSig]);

    // All hooks are above this point — safe to branch below.
    if (!form || !snapshot || snapshot.status === 'loading') return e('div', null, t('notLoaded'));
    if (snapshot.status === 'unavailable') return e('div', null, t('summary'));

    var rows = orderState[0];
    var writable = snapshot.writable !== false;

    function markDirty() { dirtyRef.current = true; }
    function setOrder(next) { markDirty(); orderState[1](next); }
    function move(i, delta) {
      var j = i + delta;
      if (j < 0 || j >= rows.length) return;
      var next = rows.slice();
      var tmp = next[i]; next[i] = next[j]; next[j] = tmp;
      setOrder(next);
    }
    function disable(id) { setOrder(rows.filter(function (x) { return x !== id; })); }
    function enable(id) { setOrder(rows.concat([id])); }

    async function save() {
      if (!writable) return;
      setStatus(t('saving'));
      try {
        // One atomic mutate; form.set() would be five non-atomic round-trips.
        var ok = await form.mutate([
          { op: 'set', path: ['engineOrder'], value: rows.join(',') },
          { op: 'set', path: ['hl'], value: hlState[0] },
          { op: 'set', path: ['concurrency'], value: Number(conState[0]) || 2 },
          { op: 'set', path: ['timeoutMs'], value: Number(timeState[0]) || 45000 },
          { op: 'set', path: ['searxngUrl'], value: searxState[0] },
        ]);
        // mutate() resolves false on a rejected write — it does not throw.
        if (!ok) { setStatus(t('fail')); return; }
        dirtyRef.current = false;
        setStatus(t('saved'));
      } catch (err) {
        setStatus(t('fail') + ': ' + (err && err.message ? err.message : String(err)));
      }
    }

    var disabled = ENGINES.filter(function (x) { return rows.indexOf(x.id) < 0; });
    var saving = statusState[0] === t('saving');

    return e('div', { style: { display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 560 } },
      e('div', { style: { fontWeight: 600, fontSize: 14 } }, t('priority')),
      e('div', { style: { fontSize: 12, opacity: 0.75 } }, t('hint')),
      e('div', { style: { display: 'flex', flexDirection: 'column', gap: 5 } },
        rows.map(function (id, i) {
          var meta = byId[id];
          return e('div', { key: id, style: { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', borderRadius: 7, border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.25))' } },
            e('span', { style: { fontFamily: 'ui-monospace, monospace', fontSize: 12, opacity: 0.7, width: 18 } }, String(i + 1)),
            e('input', { type: 'checkbox', checked: true, disabled: !writable, onChange: function () { disable(id); }, 'aria-label': meta.label }),
            e('span', { style: { flex: 1, fontSize: 13 } }, meta.label),
            e('span', { style: { fontSize: 10, opacity: 0.7, border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.4))', borderRadius: 5, padding: '1px 5px' } }, meta.free ? 'FREE' : 'KEY'),
            e('button', { type: 'button', style: btnStyle, disabled: !writable, onClick: function () { move(i, -1); } }, '↑'),
            e('button', { type: 'button', style: btnStyle, disabled: !writable, onClick: function () { move(i, 1); } }, '↓')
          );
        })
      ),
      disabled.length ? e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' } },
        e('span', { style: { fontSize: 12, opacity: 0.75 } }, t('available') + ':'),
        disabled.map(function (meta) {
          return e('button', { key: meta.id, type: 'button', style: chipStyle, disabled: !writable, onClick: function () { enable(meta.id); } }, '+ ' + meta.label);
        })
      ) : null,
      e('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 } },
        e('label', { style: { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 } }, t('hl'),
          e('input', { style: inputStyle, disabled: !writable, value: hlState[0], onChange: function (ev) { markDirty(); hlState[1](ev.target.value); } })),
        e('label', { style: { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 } }, t('concurrency'),
          e('input', { style: inputStyle, type: 'number', min: 1, max: 8, disabled: !writable, value: conState[0], onChange: function (ev) { markDirty(); conState[1](ev.target.value); } })),
        e('label', { style: { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 } }, t('timeout'),
          e('input', { style: inputStyle, type: 'number', min: 5000, max: 300000, step: 1000, disabled: !writable, value: timeState[0], onChange: function (ev) { markDirty(); timeState[1](ev.target.value); } })),
        e('label', { style: { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 } }, t('searxng'),
          e('input', { style: inputStyle, disabled: !writable, value: searxState[0], placeholder: 'http://127.0.0.1:8080', onChange: function (ev) { markDirty(); searxState[1](ev.target.value); } }))
      ),
      e('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
        e('button', { type: 'button', style: primaryStyle, disabled: !writable || saving, onClick: save }, t('save')),
        statusState[0] ? e('span', { style: { fontSize: 12, opacity: 0.8 } }, statusState[0]) : null,
        !writable ? e('span', { style: { fontSize: 12, opacity: 0.7 } }, t('readonly')) : null
      )
    );
  }

  var inject = ['slots', 'locale', 'configForms'];
  function apply(ctx) {
    ctx.effect(function () { return ctx.locale.register(NS, dict); }, 'ego-search: locale');
    var form = ctx.configForms.get(ROW_NS);
    var t = ctx.locale.bind(NS);
    function view(ownerProps) {
      var p = ownerProps || {};
      if (p.view === 'summary') return e('div', null, t('summary'));
      return e(Card, { form: form, t: function (key) { return t(key) || dict.en[key] || key; } });
    }
    ctx.slots.inject('plugins.row.config', function () {
      return ctx.slots.register({ name: 'plugins.row.config', key: PACKAGE + '#web-search-ego-google', locale: NS }, view);
    });
    ctx.slots.inject('plugins.bundle.config', function () {
      return ctx.slots.register({ name: 'plugins.bundle.config', key: PACKAGE, locale: NS }, view);
    });
  }
  return { inject: inject, apply: apply };
} });
