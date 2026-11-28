// Probe keyless HTTP search endpoints from this machine; prints a short shape summary per engine.
const UA = 'dsh-ego-google-search/2.0 (+https://github.com/liedwardtw/search-api)';
const q = 'DeepSeek Harness plugin';

async function get(url, ms = 12000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': UA, accept: 'text/html,application/json' } });
    const text = await res.text();
    return { status: res.status, type: res.headers.get('content-type') || '', text };
  } finally { clearTimeout(timer); }
}

const probes = {
  ddgLite: () => get('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q)),
  ddgHtml: () => get('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q)),
  bingHtml: () => get('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&count=20'),
  wikipedia: () => get('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(q) + '&format=json&srlimit=10&origin=*&maxlag=5'),
  hn: () => get('https://hn.algolia.com/api/v1/search?query=' + encodeURIComponent(q) + '&hitsPerPage=10&tags=story'),
  npm: () => get('https://registry.npmjs.org/-/v1/search?text=' + encodeURIComponent(q) + '&size=10'),
  crossref: () => get('https://api.crossref.org/works?query=' + encodeURIComponent(q) + '&rows=5&mailto=opensource@example.com'),
  arxiv: () => get('https://export.arxiv.org/api/query?search_query=all:' + encodeURIComponent(q) + '&max_results=5'),
  openalex: () => get('https://api.openalex.org/works?search=' + encodeURIComponent(q) + '&per-page=5&mailto=opensource@example.com'),
  firecrawlKeyless: async () => {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = await fetch('https://api.firecrawl.dev/v2/search', {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'user-agent': UA },
        body: JSON.stringify({ query: q, limit: 5 }),
      });
      return { status: res.status, type: res.headers.get('content-type') || '', text: (await res.text()).slice(0, 1500) };
    } finally { clearTimeout(timer); }
  },
};

for (const [name, fn] of Object.entries(probes)) {
  try {
    const r = await fn();
    let hint = '';
    if (/json|javascript/.test(r.type)) {
      try { const j = JSON.parse(r.text); hint = 'keys=' + Object.keys(j).slice(0, 8).join(','); } catch { hint = 'json-parse-failed'; }
    } else {
      const rlink = (r.text.match(/result-link|result__a|b_algo/g) || []).length;
      hint = 'markers=' + rlink + ' len=' + r.text.length;
    }
    console.log(name, r.status, r.type.split(';')[0], hint);
  } catch (e) { console.log(name, 'ERR', e.message); }
}
