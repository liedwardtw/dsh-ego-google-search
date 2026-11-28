// Dump compact HTML structural samples for the three HTML-SERP engines.
const UA = 'dsh-ego-google-search/2.0 (+https://github.com/liedwardtw/search-api)';
const q = 'DeepSeek Harness plugin';
async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  return await res.text();
}
function slice(label, text, re, n = 3) {
  const out = []; let m;
  while ((m = re.exec(text)) && out.length < n) out.push(m[0].replace(/\s+/g, ' ').slice(0, 700));
  console.log('=== ' + label + ' ===');
  out.forEach((s, i) => console.log(i + ': ' + s));
}

const lite = await get('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q));
slice('DDG LITE row', lite, /<a[^>]*class="result-link"[\s\S]{0,900}?result-snippet[\s\S]{0,600}?<\/td>/g, 2);

const html = await get('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q));
slice('DDG HTML result', html, /<div class="result results_links[\s\S]{0,2200}?<div class="clear"><\/div>/g, 2);

const bing = await get('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&count=20');
slice('BING li.b_algo', bing, /<li class="b_algo"[\s\S]{0,2000}?<\/li>/g, 2);
