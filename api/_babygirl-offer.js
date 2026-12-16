const { isLongTee, longTeePrice } = require('./_long-tees');
const { priceCart } = require('../assets/babygirl-offer');

module.exports = async function priceBabyGirl(items, breakdown, promoPct, sb, table) {
  const uidOf = item => String(item.uid).split('|')[0];
  const prices = new Map(breakdown.map(line => [uidOf(line), Number(line.unit_price)]));
  const ids = encodeURIComponent('(' + [...prices.keys()].map(id => JSON.stringify(id)).join(',') + ')');
  const rows = await sb(table + '?select=uid,family,attrs&uid=in.' + ids);
  if (!Array.isArray(rows)) return null;
  const families = new Map(rows.map(row => [row.uid, row.family]));
  if (items.some(item => !prices.has(uidOf(item)) || !families.has(uidOf(item)))) return null;
  // The regular storefront sets these tee families to 1500 UAH after catalog sync.
  const teeFamilies = new Set(['tee', 'icons', 'self-love', 'soft-rebel']);
  for (const { uid, family, attrs } of rows) {
    if (isLongTee({ uid, family, attrs })) prices.set(uid, longTeePrice);
    else if (uid !== 'baby-girl' && teeFamilies.has(family)) prices.set(uid, 1500);
  }
  return priceCart(items.map(item => ({
    uid: uidOf(item), qty: Math.max(1, parseInt(item.qty, 10) || 1),
    unit_price: prices.get(uidOf(item)), family: families.get(uidOf(item))
  })), promoPct);
};
