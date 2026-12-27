const teeLeads = ["eminem","pamela-90s","tee-rugrats-bedtime","tee-too-sexy-stress","soft-rebel","tee-maggie-simpson","tee-catdog","tee-pamela-gold","tee-sexsi","tee-betty-boop","tee-toy-story","tee-betty-leopard"];
const fs = require('node:fs');
const posters = require('../data/poster-tees.json');
const hidden = new Set(require('../data/hidden-poster-tees.json'));
const products = posters.concat(require('../data/graphic-tees-20261221.json').filter(p => !hidden.has(p.uid)));
const {syncProductToCrm, expectedCrmRows} = require('../api/_crm-catalog');

function needsGraphicUpdate(row, product) {
  const current = row.attrs?.catalog_release;
  if (product.uid === 'tee-mommy' && current === 'mommy-90s-20261226' && product.attrs.catalog_release === 'mommy-90s-20261226-pink') return true;
  return ['graphic-tees-20261221', 'retro-cartoons-20261221'].includes(current) &&
    product.attrs.catalog_release === current + '-v2';
}

async function restoreBritneyAndCheckCatalog(sb, fallback) {
  const uid = 'britney-bubble';
  const path = 'bg_products?uid=eq.' + uid;
  let [britney] = await sb(path + '&select=*');
  if (britney?.attrs?.poster_collection_crm_checked === true) return;
  if (!britney) {
    if (!fallback || !fs.existsSync(fallback.photo_main)) throw Error('Missing Britney Bubble original');
    await sb('bg_products?on_conflict=uid', {method:'POST', headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},
      body:JSON.stringify({...fallback, active:true, in_grid:true, price:1790})});
  }
  [britney] = await sb(path, {method:'PATCH', body:JSON.stringify({active:true, in_grid:true, price:1790})});
  const uids = posters.map(p => p.uid).concat(uid);
  const filter = 'in.(' + uids.join(',') + ')';
  const cards = await sb('bg_products?uid=' + filter + '&select=*');
  if (cards.length !== uids.length || !cards.every(p => p.active && p.in_grid && Number(p.price) === 1790) ||
      !posters.every(p => cards.find(c => c.uid === p.uid)?.colors?.length === 3)) throw Error('Admin catalog verification failed');
  const origin = 'https://www.babygirl.com.ua';
  const crmPath = 'products?bg_uid=' + filter + '&select=sku,bg_uid,name,price,description,image_url,is_active';
  function matches(product, rows) {
    return expectedCrmRows(product, origin).every(e => rows.some(r => r.sku === e.sku && r.bg_uid === e.bg_uid &&
      r.is_active && Number(r.price) === e.price && r.name === e.name && r.description === e.description && r.image_url === e.image_url));
  }
  let crm = await sb(crmPath);
  for (const card of cards) {
    if (!matches(card, crm)) await syncProductToCrm(sb, card, {siteOrigin:origin});
  }
  crm = await sb(crmPath);
  if (!cards.every(p => matches(p, crm))) throw Error('CRM card or color missing');
  await sb(path, {method:'PATCH', body:JSON.stringify({attrs:{...britney.attrs, poster_collection_crm_checked:true}})});
  console.log('Verified 26 poster tees and 78 color variants in CRM; 27 active admin cards including Britney Bubble.');
}

async function main() {
  const html = fs.readFileSync('index.html', 'utf8');
  const pattern = /(<script id="DATA" type="application\/json">)([\s\S]*?)(<\/script>)/;
  if (!pattern.test(html)) throw Error('Missing storefront catalog');
  const updated = html.replace(pattern, (_, open, raw, close) => {
    const data = JSON.parse(raw);
    for (const product of products) {
      for (const color of product.colors) fs.accessSync(color.photo);
      const existing = data.all.find(row => row.uid === product.uid);
      if (!existing) data.all.push(product);
      else if (needsGraphicUpdate(existing, product)) Object.assign(existing, product);
      if (!data.grid.includes(product.uid)) data.grid.push(product.uid);
    }
    const first = teeLeads.filter(uid => data.all.some(x => x.uid === uid));
    for (const row of data.all) {
      if (teeLeads.includes(row.uid)) row.sort_order = -35 + teeLeads.indexOf(row.uid);
      if (require('../api/_long-tees').isLongTee(row)) Object.assign(row, {price:2190,price_old:null});
      else if (['tee','icons','self-love','soft-rebel'].includes(row.family)) Object.assign(row,{price:1790,price_old:2100});
    }
    const start = data.grid.findIndex(uid => data.all.some(x => x.uid === uid && x.family === 'tee'));
    data.grid = data.grid.filter(uid => !first.includes(uid));
    data.grid.splice(start, 0, ...first);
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
    if (teeLeads.includes(p.uid) && row.sort_order !== p.sort_order) {
      [row] = await sb('bg_products?uid=eq.' + p.uid, {method:'PATCH', body:JSON.stringify({sort_order:p.sort_order})});
      if (row?.sort_order !== p.sort_order) throw Error('Unexpected tee order ' + p.uid);
    }
    if (p.uid === 'tee-mommy' && row.description?.startsWith('«Мам», «мамочко»')) {
      const [updatedMommy] = await sb('bg_products?uid=eq.tee-mommy&description=eq.' + encodeURIComponent(row.description), {
        method:'PATCH', body:JSON.stringify({description:p.description})
      });
      if (updatedMommy?.description !== p.description) throw Error('MOMMY description changed concurrently');
      row = updatedMommy;
    }
    if (row.attrs?.catalog_release === p.attrs.catalog_release) continue;
    if (p.uid === 'tee-cynthia' && row.attrs?.catalog_release === 'retro-tees-20261221-d') {
      const pink = p.colors.find(c => c.code === 'pink');
      const photos = row.photos.filter(url => url !== pink.photo);
      const sizeIndex = photos.indexOf('assets/size-oversize.webp');
      photos.splice(sizeIndex < 0 ? photos.length : sizeIndex, 0, pink.photo);
      [row] = await sb('bg_products?uid=eq.tee-cynthia', {method:'PATCH', body:JSON.stringify({
        colors:[...row.colors.filter(c => c.code !== 'pink'),pink], photos,
        attrs:{...row.attrs,specs:p.attrs.specs,catalog_release:'poster-tees-pending'}
      })});
    }
    if (needsGraphicUpdate(row, p) || row.attrs?.catalog_release === 'poster-tees-20261207' || row.attrs?.catalog_release === 'poster-tees-pending') {
      const color = row.colors.find(c => c.code === p.colors[0].code);
      if (!color) throw Error('Missing cover variant ' + p.uid);
      const colors = [color, ...row.colors.filter(c => c.code !== color.code)];
      const photos = [color.photo, ...row.photos.filter(photo => photo !== color.photo)];
      [row] = await sb('bg_products?uid=eq.' + p.uid, {method:'PATCH', body:JSON.stringify({
        title:p.title, description:p.description, photo_main:color.photo, colors, photos,
        attrs:{...row.attrs, ...(['tee-sexsi', 'tee-catdog', 'tee-titi', 'tee-mommy'].includes(p.uid) ? {specs:p.attrs.specs} : {}), catalog_release:'poster-tees-pending'}
      })});
    }
    if (row.photo_main !== p.photo_main || row.colors[0].code !== p.colors[0].code) throw Error('Unexpected cover ' + p.uid);
    if (row.attrs?.catalog_release !== 'poster-tees-pending' || row.title !== p.title || Number(row.price) !== 1790 ||
        !row.active || !row.in_grid || row.description !== p.description || !p.colors.every(c => row.colors?.some(v => v.code === c.code && v.photo === c.photo))) throw Error('Unexpected product ' + p.uid);
    await syncProductToCrm(sb, row, {siteOrigin:'https://www.babygirl.com.ua'});
    const crm = await sb('products?bg_uid=eq.' + p.uid + '&select=sku,price,is_active');
    if (!expectedCrmRows(row).every(e => crm.some(r => r.sku === e.sku && Number(r.price) === 1790 && r.is_active))) throw Error('CRM verification: ' + p.uid);
    await sb('bg_products?uid=eq.' + p.uid, {method:'PATCH', body:JSON.stringify({attrs:{...row.attrs, catalog_release:p.attrs.catalog_release}})});
  }
  const embedded = JSON.parse(updated.match(pattern)[2]);
  await restoreBritneyAndCheckCatalog(sb, embedded.all.find(p => p.uid === 'britney-bubble'));
  console.log('Poster tees verified: ' + rows.length + ' catalog entries');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
