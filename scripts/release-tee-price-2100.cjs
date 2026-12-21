const {isLongTee,longTeePrice}=require('../api/_long-tees');
const release = 'tee-1790-long-2190-20261221';
const receiptPath = 'bg_products?uid=eq.tee-too-sexy-stress';
const price = 1790;
const priceOld = 2100;

async function request(path, patch) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(process.env.SUPABASE_URL + '/rest/v1/' + path, {
    method: patch ? 'PATCH' : 'GET',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    },
    body: patch ? JSON.stringify(patch) : undefined
  });
  if (!response.ok) throw new Error('Catalog request failed: HTTP ' + response.status);
  return response.json();
}

async function main() {
  if (process.env.VERCEL_ENV !== 'production') return;
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Catalog service configuration missing');
  }

  const [receipt] = await request(receiptPath + '&select=uid,attrs');
  if (!receipt) throw new Error('T-shirt release receipt product missing');
  if (receipt.attrs?.tee_price_release === release) return;

  const rows = await request('bg_products?active=eq.true&select=uid,family,attrs&limit=1000');
  if (!rows.length || rows.length >= 1000) throw Error('Unexpected catalog size');
  const regular = rows.filter(p => !isLongTee(p) && ['tee','icons','self-love','soft-rebel'].includes(p.family));
  for (const [items,amount,old] of [[regular,price,priceOld],[rows.filter(isLongTee),longTeePrice,null]]) {
    if (!items.length) throw Error('Missing tee family');
    for (let i=0;i<items.length;i+=35) {
      const batch = items.slice(i,i+35);
      const ids = batch.map(p=>encodeURIComponent(p.uid)).join(',');
      const catalog = 'bg_products?active=eq.true&uid=in.('+ids+')&select=uid,price,price_old';
      const crm = 'products?bg_uid=in.('+ids+')&select=bg_uid,price';
      const before = await request(crm);
      if (before.length >= 1000) throw Error('Unexpected CRM size');
      const updated = await request(catalog,{price:amount,price_old:old});
      const synced = await request(crm,{price:amount});
      if (updated.length !== batch.length || updated.some(p=>Number(p.price)!==amount || Number(p.price_old)!==Number(old)) ||
          synced.length !== before.length || synced.some(p=>Number(p.price)!==amount)) throw Error('Price verification failed');
    }
  }
  for (const [i,uid] of ["eminem","pamela-90s","tee-rugrats-bedtime","tee-too-sexy-stress","soft-rebel"].entries()) {
    if (regular.some(p=>p.uid===uid)) await request('bg_products?active=eq.true&uid=eq.'+uid+'&select=uid',{sort_order:-35+i,in_grid:true});
  }
  const [current] = await request(receiptPath + '&select=attrs');
  const [saved] = await request(receiptPath + '&select=attrs', {
    attrs: { ...current.attrs, tee_price_release: release }
  });
  if (saved?.attrs?.tee_price_release !== release) throw new Error('Release receipt verification failed');
  console.log('Verified regular and long tee prices.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
