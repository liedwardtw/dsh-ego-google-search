const UA = 'dsh-ego-google-search/2.0 (+https://github.com/liedwardtw/search-api)';
const q = 'DeepSeek Harness plugin';
for (const [name, url] of [
  ['lite', 'https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q)],
  ['html', 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q)],
]) {
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  const t = await r.text();
  console.log(name, r.status, r.url, 'len=', t.length, 'result-link=', t.indexOf('result-link'), 'result__a=', t.indexOf('result__a'));
  console.log(t.slice(0, 400).replace(/\s+/g, ' '));
}
