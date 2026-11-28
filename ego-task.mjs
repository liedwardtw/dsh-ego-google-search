// ego-browser multi-engine search task. Runs INSIDE `ego-browser nodejs`
// (custom helpers: taskSpace, task.finish). The plugin inlines its request into
// REQUEST below, runs this file, and parses the single line printed after
// DSH_EGO_SEARCH_RESULT:. The task space is ALWAYS closed before exit.
const REQUEST = {"query":"placeholder","maxResults":10,"hl":"zh-TW","engine":"google","id":"placeholder"};

const ENGINE_OK = new Set(['google', 'bing', 'ddg']);
const MARKER = 'DSH_EGO_SEARCH_RESULT:';
const emit = (payload) => console.log(MARKER + JSON.stringify(payload));
const task = await taskSpace(`dsh-web-search-${REQUEST.id}`);

// Runs in the PAGE. One extractor per engine; all return { results, blocked }.
function extractInPage({ maxResults, engine }) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const ownHost = (h) => /(^|\.)google\.[a-z.]+$/.test(h) || /(^|\.)bing\.com$/.test(h) || /(^|\.)duckduckgo\.com$/.test(h) || h.endsWith('gstatic.com') || h.endsWith('googleusercontent.com');
  const b64url = (s) => { try { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))); } catch { return null; } };
  const out = [];
  const seen = new Set();
  const add = (href, title, snippet, publishedAt) => {
    if (out.length >= maxResults) return;
    let url;
    try { url = new URL(href, location.href); } catch { return; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (ownHost(url.hostname)) return;
    if (seen.has(url.href)) return;
    title = clean(title);
    if (!title) return;
    snippet = clean(snippet || '').replace(/\s*·\s*(翻譯這個網頁|翻译这个网页|Translate this page)\s*$/i, '');
    if (snippet.length > 600) snippet = snippet.slice(0, 600) + '…';
    seen.add(url.href);
    out.push({ url: url.href, title, ...(snippet ? { snippet } : {}), ...(publishedAt ? { publishedAt } : {}) });
  };
  const datePrefix = (s) => {
    let publishedAt;
    const m = s.match(/^([A-Z][a-z]{2} \d{1,2}, \d{4}|\d{4}年\d{1,2}月\d{1,2}日|\d{4}-\d{2}-\d{2})\s*[—–-]\s*/);
    if (m) {
      s = s.slice(m[0].length);
      const raw = m[1];
      let iso;
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) iso = raw;
      else if (raw.includes('年')) { const p = raw.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/); if (p) iso = `${p[1]}-${p[2].padStart(2, '0')}-${p[3].padStart(2, '0')}`; }
      else { const d = new Date(raw); if (!Number.isNaN(d.getTime())) iso = d.toISOString().slice(0, 10); }
      publishedAt = iso;
    } else {
      const rel = s.match(/^(\d+)\s*(天|小时|小時|分钟|分鐘|days?|hours?|minutes?)\s*(?:前|ago)\s*[—–-]\s*/i) || s.match(/^(昨天|Yesterday)\s*[—–-]\s*/i);
      if (rel) {
        s = s.slice(rel[0].length);
        let ms;
        if (/昨天|Yesterday/.test(rel[1])) ms = 86400000;
        else { const per = /天|day/i.test(rel[2]) ? 86400000 : /小时|小時|hour/i.test(rel[2]) ? 3600000 : 60000; ms = Number(rel[1]) * per; }
        publishedAt = new Date(Date.now() - ms).toISOString().slice(0, 10);
      }
    }
    return { snippet: s, publishedAt };
  };

  const body = document.body ? document.body.innerText || '' : '';
  if (engine === 'google') {
    for (const h3 of document.querySelectorAll('h3')) {
      if (out.length >= maxResults) break;
      const a = h3.closest('a[href]') || (h3.parentElement && h3.parentElement.closest('a[href]'));
      if (!a) continue;
      let container = a;
      for (let i = 0; i < 8 && container && container !== document.body; i++) { container = container.parentElement; if (container && container.querySelector('.VwiC3b, [data-sncf]')) break; }
      let snippet = '';
      if (container) for (const el of container.querySelectorAll('.VwiC3b, [data-sncf]')) { if (el.querySelector('h3, cite')) continue; const t = clean(el.textContent); if (!t || t.startsWith(clean(h3.textContent))) continue; snippet = t; if (el.classList.contains('VwiC3b')) break; }
      const d = datePrefix(snippet);
      add(a.href, h3.textContent, d.snippet, d.publishedAt);
    }
    return { results: out, blocked: /\/sorry\/|unusual traffic|recaptcha/i.test(location.href + ' ' + document.title) };
  }
  if (engine === 'bing') {
    for (const li of document.querySelectorAll('li.b_algo')) {
      if (out.length >= maxResults) break;
      const a = li.querySelector('h2 a[href]');
      if (!a) continue;
      let href = a.href;
      const u = new URL(href, location.href).searchParams.get('u');
      if (u && u.startsWith('a1')) href = b64url(u.slice(2)) || href;
      const cap = li.querySelector('.b_caption p, .b_paractl p, p');
      const d = datePrefix(cap ? cap.textContent : '');
      add(href, a.textContent, d.snippet, d.publishedAt);
    }
    return { results: out, blocked: /captcha|verify you are human|unusual traffic/i.test(location.href + ' ' + body.slice(0, 3000)) };
  }
  // DuckDuckGo (html endpoint)
  for (const a of document.querySelectorAll('a.result__a')) {
    if (out.length >= maxResults) break;
    let href = a.href;
    try { const uddg = new URL(href, location.href).searchParams.get('uddg'); if (uddg) href = decodeURIComponent(uddg); } catch {}
    const row = a.closest('.result') || a.parentElement?.parentElement;
    const sn = row && row.querySelector('.result__snippet');
    const d = datePrefix(sn ? sn.textContent : '');
    add(href, a.textContent, d.snippet, d.publishedAt);
  }
  return { results: out, blocked: /anomaly|captcha|unusual traffic|bot detected/i.test(location.href + ' ' + body.slice(0, 3000)) };
}

function buildUrl(engine) {
  const p = new URLSearchParams({ q: REQUEST.query });
  if (engine === 'google') { p.set('num', String(Math.min(Math.max(REQUEST.maxResults + 4, 10), 30))); p.set('hl', REQUEST.hl); p.set('pws', '0'); p.set('nfpr', '1'); p.set('filter', '0'); return `https://www.google.com/search?${p}`; }
  if (engine === 'bing') { p.set('count', '30'); p.set('setlang', REQUEST.hl); return `https://www.bing.com/search?${p}`; }
  p.set('kl', REQUEST.hl === 'zh-TW' ? 'tw-tzh' : REQUEST.hl); return `https://html.duckduckgo.com/html/?${p}`;
}

try {
  const engine = ENGINE_OK.has(REQUEST.engine) ? REQUEST.engine : 'google';
  const page = task.page('p1');
  await page.goto(buildUrl(engine), { timeout: 30000 });
  await page.waitForLoadState();
  try { await page.waitForSelector(engine === 'google' ? '#search h3' : engine === 'bing' ? 'li.b_algo' : 'a.result__a', { state: 'visible', timeout: 8000 }); } catch {}
  const data = await page.evaluate(extractInPage, { maxResults: REQUEST.maxResults, engine });
  if (data.blocked || !data.results.length) {
    emit({ ok: false, code: 'EGO_BLOCKED', message: `${engine} served a CAPTCHA / unusual-traffic page or no results.` });
  } else {
    emit({ ok: true, engine, sources: data.results, finalUrl: data.url || data.results[0].url });
  }
} catch (error) {
  emit({ ok: false, code: 'EGO_TASK_FAILED', message: String((error && error.message) || error) });
} finally {
  try { await task.finish({ keep: [] }); } catch {}
}
