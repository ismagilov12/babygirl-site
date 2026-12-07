const fs = require('node:fs');
const products = require('../data/poster-tees.json');
const {syncProductToCrm, expectedCrmRows} = require('../api/_crm-catalog');

async function main() {
  const html = fs.readFileSync('index.html', 'utf8');
  const pattern = /(<script id="DATA" type="application\/json">)([\s\S]*?)(<\/script>)/;
  if (!pattern.test(html)) throw Error('Missing storefront catalog');
  const updated = html.replace(pattern, (_, open, raw, close) => {
    const data = JSON.parse(raw);
    for (const product of products) {
      for (const color of product.colors) fs.accessSync(color.photo);
      if (!data.all.some(row => row.uid === product.uid)) data.all.push(product);
      if (!data.grid.includes(product.uid)) data.grid.push(product.uid);
    }
    return open + JSON.stringify(data) + close;
  });
  fs.writeFileSync('index.html', updated);
  if (process.env.VERCEL_ENV !== 'production') return;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const origin = process.env.SUPABASE_URL;
  if (!key || !origin) throw Error('Missing catalog configuration');
  async function sb(path, options = {}) {
    const response = await fetch(origin + '/rest/v1/' + path, {...options,
      headers: {apikey:key, Authorization:'Bearer ' + key, 'Content-Type':'application/json', Prefer:'return=representation', ...options.headers},
      signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw Error('Poster collection: ' + path.split('?')[0] + ' HTTP ' + response.status);
    const body = await response.text();
    return body ? JSON.parse(body) : [];
  }
  const filter = 'uid=in.(' + products.map(p => p.uid).join(',') + ')';
  const current = await sb('bg_products?' + filter + '&select=*');
  const missing = products.filter(p => !current.some(row => row.uid === p.uid));
  if (missing.length) await sb('bg_products?on_conflict=uid', {
    method:'POST', headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},
    body:JSON.stringify(missing.map(p => ({...p, attrs:{...p.attrs, catalog_release:'poster-tees-pending'}})))});
  const rows = await sb('bg_products?' + filter + '&select=*');
  for (const p of products) {
    let row = rows.find(item => item.uid === p.uid);
    if (!row) throw Error('Missing product ' + p.uid);
    if (row.attrs?.catalog_release === p.attrs.catalog_release) continue;
    if (row.attrs?.catalog_release === 'poster-tees-20261207' || row.attrs?.catalog_release === 'poster-tees-pending') {
      const color = row.colors.find(c => c.code === p.colors[0].code);
      if (!color) throw Error('Missing cover variant ' + p.uid);
      const colors = [color, ...row.colors.filter(c => c.code !== color.code)];
      const photos = [color.photo, ...row.photos.filter(photo => photo !== color.photo)];
      [row] = await sb('bg_products?uid=eq.' + p.uid, {method:'PATCH', body:JSON.stringify({
        title:p.title, description:p.description, photo_main:color.photo, colors, photos,
        attrs:{...row.attrs, catalog_release:'poster-tees-pending'}
      })});
    }
    if (row.photo_main !== p.photo_main || row.colors[0].code !== p.colors[0].code) throw Error('Unexpected cover ' + p.uid);
    if (row.attrs?.catalog_release !== 'poster-tees-pending' || row.title !== p.title || Number(row.price) !== 1500 ||
        !row.active || !row.in_grid || row.description !== p.description || !p.colors.every(c => row.colors?.some(v => v.code === c.code && v.photo === c.photo))) throw Error('Unexpected product ' + p.uid);
    await syncProductToCrm(sb, row, {siteOrigin:'https://www.babygirl.com.ua'});
    const crm = await sb('products?bg_uid=eq.' + p.uid + '&select=sku,price,is_active');
    if (!expectedCrmRows(row).every(e => crm.some(r => r.sku === e.sku && Number(r.price) === 1500 && r.is_active))) throw Error('CRM verification: ' + p.uid);
    await sb('bg_products?uid=eq.' + p.uid, {method:'PATCH', body:JSON.stringify({attrs:{...row.attrs, catalog_release:p.attrs.catalog_release}})});
  }
  console.log('Poster tees verified: ' + rows.length + ' catalog entries');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
