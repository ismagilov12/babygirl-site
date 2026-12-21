const { isLongTee, longTeePrice } = require('./_long-tees');
// api/feed.js — Facebook/Google Shopping XML product feed for BabyGirl
// URL: https://babygirl.com.ua/feed.xml (rewrite в vercel.json) -> /api/feed
// Тянет из bg_products (active=true), генерит XML в формате Google Shopping (RSS 2.0 + g:* namespace).
// Multi-color товары -> отдельный SKU на цвет + общий g:item_group_id.

const cfg = require('./_config');
const crmCatalog = require('./_crm-catalog');
const feedGroups = require('./_feed-groups');
const T = cfg.T;

const SITE = 'https://www.' + String(cfg.SITE_DOMAIN || 'babygirl.com.ua').replace(/^www\./, '');
const BRAND = cfg.PROJECT_NAME || 'BabyGirl';
const FEED_DISABLED_BY_DEFAULT_FAMILIES = new Set(['crop', 'belt', 'accessory', 'accessories', 'longsleeve']);
const FEED_DISABLED_BY_DEFAULT_UIDS = new Set([
  'ls-soft-rebel',
  'ls-barbwire',
  'hoodie-eminem',
  'baby-girl',
  'long-baby-girl'
]);

const hiddenPosterTees = new Set(require('../data/hidden-poster-tees.json'));
function isFeedEnabled(p, family) {
  if (hiddenPosterTees.has(p.uid)) return false;
  if (/^(plate|mug|cup|tableware|dish|dishes|ceramic|ceramics)$/i.test(String(family || p.family || ''))
      || /^(plate|mug|cup)-/.test(String(p.uid || ''))) return false;
  if (["hoodie-big-heart-bigger-ass","hoodie-pussy-power-new","hoodie-baby-doll","hoodie-smile-horny","hoodie-sexual-energy"].includes(p.uid)) return false;
  const attrs = (p && p.attrs) || {};
  if (attrs.feed_enabled === false) return false;
  if (attrs.feed_enabled === true || attrs.in_feed === true) return true;
  if (FEED_DISABLED_BY_DEFAULT_UIDS.has(p.uid)) return false;
  if (FEED_DISABLED_BY_DEFAULT_FAMILIES.has(family)) return false;
  return p.in_grid !== false;
}

function xmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function absUrl(path) {
  if (!path) return '';
  const storagePrefix = 'https://fsihlzzjewhxpogvjapu.supabase.co/storage/v1/object/public/product-photos/';
  if (String(path).startsWith(storagePrefix)) {
    return SITE + '/api/catalog-image?src=' + encodeURIComponent('storage/' + String(path).slice(storagePrefix.length)) + '&v=1';
  }
  const local = String(path).replace(SITE + '/', '').replace(/^\/+/, '');
  if (/^assets\/[a-zA-Z0-9_-]+\.(webp|png|jpe?g)$/i.test(local)) {
    return SITE + '/api/catalog-image?src=' + encodeURIComponent(local) + '&v=' + feedGroups.imageVersion(local);
  }
  if (/^https?:\/\//i.test(path)) return path;
  return SITE + '/' + String(path).replace(/^\/+/, '');
}

function buildLink(uid, colorCode) {
  return SITE + '/?p=' + encodeURIComponent(uid) + (colorCode ? '&c=' + encodeURIComponent(colorCode) : '');
}

function isImage(url) {
  if (!url) return false;
  return /\.(webp|jpe?g|png|gif)(\?.*)?$/i.test(String(url));
}

// Картинки размерной сетки (assets/size-oversize.webp, assets/size-long.webp, ...).
// В фид их пускать нельзя: для Meta/Google это текстовый баннер — item получает
// "низкое качество изображения", а в DPA-карусели вместо вещи показывается таблица.
function isSizeChart(url) {
  if (/(^|\/)suit-baby-girl-logo\./i.test(String(url || ''))) return true;
  return /(^|\/)[^/]*size-(guide|oversize|long)[^/]*\.(webp|jpe?g|png|gif)(\?.*)?$/i.test(String(url || ''));
}

function makeItem(p, color) {
  const isVariant = !!color;
  const group = feedGroups.category(p, 'uk');
  const variant = feedGroups.variant(p, color);
  const sku = isVariant ? (p.uid + '-' + color.code) : p.uid;
  const title = variant.titleSuffix ? (p.title + ' — ' + variant.titleSuffix) : p.title;
  const rawMain = isVariant && color.photo ? color.photo : (p.photo_main || (Array.isArray(p.photos) && p.photos[0]));
  const mainPhoto = isSizeChart(rawMain) ? null : rawMain;
  if (!mainPhoto || !isImage(mainPhoto)) return null;

  // Use the selected color gallery; do not advertise another color as an extra image.
  const allPhotos = isVariant && Array.isArray(color.photos) && color.photos.length
    ? color.photos
    : (isVariant && Array.isArray(p.colors) && p.colors.length > 1
      ? [] : (Array.isArray(p.photos) ? p.photos : []));
  const extras = allPhotos.filter(u => isImage(u) && u !== mainPhoto && !isSizeChart(u)).slice(0, 20);

  const desc = p.description || (BRAND + ' · ' + p.title + (isVariant ? ' (' + (color.name || color.code) + ')' : ''));
  const sizes = Array.isArray(p.sizes) && p.sizes.length ? p.sizes.join(', ') : 'ONE SIZE';
  const priceNum = isLongTee(p) ? longTeePrice : Number(p.price) || 0;
  if (priceNum <= 0) return null;
  const oldNum = isLongTee(p) ? 0 : Number(p.price_old) || 0;
  const hasSale = oldNum > priceNum && priceNum > 0;
  const price = (hasSale ? oldNum : priceNum).toFixed(2) + ' UAH';
  const salePrice = priceNum.toFixed(2) + ' UAH';

  const lines = [];
  lines.push('    <item>');
  lines.push('      <g:id>' + xmlEscape(sku) + '</g:id>');
  if (variant.groupId) lines.push('      <g:item_group_id>' + xmlEscape(variant.groupId) + '</g:item_group_id>');
  lines.push('      <g:title>' + xmlEscape(title) + '</g:title>');
  lines.push('      <g:description>' + xmlEscape(desc) + '</g:description>');
  lines.push('      <g:link>' + xmlEscape(buildLink(p.uid, isVariant ? color.code : null)) + '</g:link>');
  lines.push('      <g:image_link>' + xmlEscape(absUrl(mainPhoto)) + '</g:image_link>');
  extras.forEach(u => { lines.push('      <g:additional_image_link>' + xmlEscape(absUrl(u)) + '</g:additional_image_link>'); });
  var _av = (p.attrs && p.attrs.feed_availability) || 'in stock';
  lines.push('      <g:availability>' + xmlEscape(_av) + '</g:availability>');
  if (_av === 'preorder' || _av === 'backorder') {
    var _d = new Date(Date.now() + (Number((p.attrs && p.attrs.feed_ship_days) || 5)) * 86400000);
    lines.push('      <g:availability_date>' + _d.toISOString().replace(/\.\d{3}Z$/, '+00:00') + '</g:availability_date>');
  }
  lines.push('      <g:condition>new</g:condition>');
  lines.push('      <g:price>' + xmlEscape(price) + '</g:price>');
  if (hasSale) lines.push('      <g:sale_price>' + xmlEscape(salePrice) + '</g:sale_price>');
  lines.push('      <g:brand>' + xmlEscape(BRAND) + '</g:brand>');
  if (variant.color) lines.push('      <g:color>' + xmlEscape(variant.color) + '</g:color>');
  if (variant.pattern) lines.push('      <g:pattern>' + xmlEscape(variant.pattern) + '</g:pattern>');
  lines.push('      <g:size>' + xmlEscape(sizes) + '</g:size>');
  lines.push('      <g:gender>female</g:gender>');
  lines.push('      <g:age_group>adult</g:age_group>');
  lines.push('      <g:google_product_category>' + xmlEscape(group.googleCategory) + '</g:google_product_category>');
  lines.push('      <g:product_type>' + xmlEscape(group.productType) + '</g:product_type>');
  lines.push('      <g:custom_label_4>' + xmlEscape(group.key) + '</g:custom_label_4>');
  lines.push('      <g:identifier_exists>no</g:identifier_exists>');
  lines.push('      <g:custom_label_0>' + xmlEscape(p.family || '') + '</g:custom_label_0>');
  if (p.ribbon) lines.push('      <g:custom_label_1>' + xmlEscape(p.ribbon) + '</g:custom_label_1>');
  lines.push('    </item>');
  return lines.join('\n');
}

function fail(res, code, msg) {
  res.status(code);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(String(msg || 'error'));
}

module.exports = async function handler(req, res) {
  const sbUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!sbUrl || !key) { fail(res, 500, 'Supabase env not configured'); return; }

  let rows;
  try {
    const r = await fetch(sbUrl + '/rest/v1/' + T.PRODUCTS + '?select=uid,title,family,price,price_old,ribbon,photo_main,photos,sizes,colors,description,active,in_grid,attrs&active=eq.true&order=sort_order.asc', {
      headers: { apikey: key, Authorization: 'Bearer ' + key }
    });
    if (!r.ok) { fail(res, 502, 'Supabase fetch failed: ' + r.status); return; }
    rows = await r.json();
  } catch (e) {
    fail(res, 500, 'fetch err: ' + (e && e.message));
    return;
  }

  const items = [];
  for (const rawProduct of (rows || [])) {
    const p = crmCatalog.ensureHoodieDefaults(rawProduct);
    const family = String(p.family || '').toLowerCase();
    if (p.active === false) continue;   // страховка: скрытый товар не должен попасть в фид
    if (!isFeedEnabled(p, family)) continue; // керується в адмінці через attrs.feed_enabled
    if (/^sg-/.test(family)) continue;  // основной фид зеркалит витрину BabyGirl, без Showgirl
    if (Array.isArray(p.colors) && p.colors.length > 0) {
      for (const c of p.colors) {
        if (!c || !c.code) continue;
        const it = makeItem(p, c);
        if (it) items.push(it);
      }
    } else {
      const it = makeItem(p, null);
      if (it) items.push(it);
    }
  }

  const now = new Date().toUTCString();
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">\n' +
    '  <channel>\n' +
    '    <title>' + xmlEscape(BRAND) + ' Catalog</title>\n' +
    '    <link>' + SITE + '</link>\n' +
    '    <description>' + xmlEscape(BRAND) + ' product feed for Facebook Catalog / Google Merchant Center</description>\n' +
    '    <lastBuildDate>' + now + '</lastBuildDate>\n' +
    items.join('\n') + '\n' +
    '  </channel>\n' +
    '</rss>\n';

  res.status(200);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.send(xml);
};

