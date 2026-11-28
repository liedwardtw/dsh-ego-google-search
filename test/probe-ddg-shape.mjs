// Raw sample around result-link / result__a markers.
const UA = 'dsh-ego-google-search/2.0 (+https://github.com/liedwardtw/search-api)';
const q = 'DeepSeek Harness plugin';
async function get(url) { const r = await fetch(url, { headers: { 'user-agent': UA } }); return await r.text(); }
function around(label, text, needle, n = 2) {
  const out = []; let i = 0;
  while (out.length < n) {
    const at = text.indexOf(needle, i);
    if (at < 0) break;
    out.push(text.slice(Math.max(0, at - 250), at + 900).replace(/\s+/g, ' '));
    i = at + needle.length;
  }
  console.log('=== ' + label + ' (' + out.length + ') ===');
  out.forEach((s, k) => console.log(k + ': ' + s));
}
const lite = await get('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q));
around('DDG LITE', lite, 'result-link');
const html = await get('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q));
around('DDG HTML', html, 'result__a');
