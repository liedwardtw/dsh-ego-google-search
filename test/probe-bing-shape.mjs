const UA = 'dsh-ego-google-search/2.0 (+https://github.com/liedwardtw/search-api)';
const q = 'DeepSeek Harness plugin';
const r = await fetch('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&count=20&setlang=zh-TW', { headers: { 'user-agent': UA } });
const t = await r.text();
console.log('status', r.status, 'len', t.length);
// first li.b_algo h2 block
const li = t.match(/<li class="b_algo"[\s\S]{0,5000}?<\/li>/);
if (li) {
  const h2 = li[0].match(/<h2[^>]*>[\s\S]{0,1200}?<\/h2>/);
  console.log('H2:', h2 ? h2[0].replace(/\s+/g, ' ').slice(0, 800) : 'none');
  const cap = li[0].match(/<p[^>]*>[\s\S]{0,700}?<\/p>/);
  console.log('P:', cap ? cap[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').slice(0, 400) : 'none');
  const u = h2 && h2[0].match(/[?&]u=a1([A-Za-z0-9_-]+)/);
  if (u) {
    try { console.log('DECODED:', Buffer.from(u[1], 'base64url').toString('utf8')); } catch (e) { console.log('decode err', e.message); }
  }
}
