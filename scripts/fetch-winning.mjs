// 到財政部稅務入口網抓統一發票中獎號碼，更新 winning.json
// 由 GitHub Actions 定期執行（.github/workflows/winning.yml）
import fs from 'node:fs';
const FILE = new URL('../winning.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const pad = n => String(n).padStart(2, '0');

// 要檢查的期別：最近 6 期（含還沒開獎的，抓不到就跳過）
const now = new Date(Date.now() + 8 * 3600e3); // 台灣時間
let y = now.getUTCFullYear() - 1911, m = now.getUTCMonth() + 1;
m = m % 2 ? m : m - 1;
const keys = [];
for (let i = 0; i < 6; i++) {
  keys.push(`${y}${pad(m)}`);
  m -= 2; if (m < 1) { m += 12; y -= 1; }
}

const toDate = (ry, mo, d) => `${+ry + 1911}-${pad(mo)}-${pad(d)}`;
let changed = false;
for (const k of keys) {
  const url = `https://www.etax.nat.gov.tw/etw-main/ETW183W2_${k}`;
  let html;
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (invoice-app winning-number updater)' } });
    if (!res.ok) { console.log(k, 'HTTP', res.status); continue; }
    html = await res.text();
  } catch (e) { console.log(k, 'fetch failed', e.message); continue; }
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const grab = re => (text.match(re) || [])[1];
  const special = grab(/特別獎\s*(\d{8})/);
  const grand = grab(/特獎\s*(\d{8})/);
  const firstBlock = grab(/頭獎\s*((?:\d{8}[\s、,]*){1,5})/) || '';
  const first = firstBlock.match(/\d{8}/g) || [];
  const extraBlock = grab(/增開六獎\s*((?:\d{3}(?!\d)[\s、,]*){1,5})/) || '';
  const extra = extraBlock.match(/\d{3}/g) || [];
  if (!special || !grand || first.length < 1) { console.log(k, 'not drawn yet / not parsed'); continue; }
  const c = text.match(/領獎期間自\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日起至\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日止/);
  const label = `${k.slice(0, 3)}年${k.slice(3)}-${pad(+k.slice(3) + 1)}月`;
  const rec = { label, special, grand, first, extra, claim: c ? [toDate(c[1], c[2], c[3]), toDate(c[4], c[5], c[6])] : null };
  if (JSON.stringify(data.periods[k]) !== JSON.stringify(rec)) { data.periods[k] = rec; changed = true; console.log(k, 'updated', rec); }
  else console.log(k, 'same');
}
if (changed) {
  data.updated = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  // 只保留最近 12 期
  const ks = Object.keys(data.periods).sort().slice(-12);
  data.periods = Object.fromEntries(ks.map(k => [k, data.periods[k]]));
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n');
}
