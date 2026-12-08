const priceBabyGirl = require('./_babygirl-offer');
const showgirlOffer = require('../assets/showgirl-offer');
// api/order.js — frontend → Supabase (+ optional KeyCRM proxy)
// Скелет із досвіду ULTERA · v3 hardened

const cfg = require('./_config');
const blackFriday = require('./_black-friday');
const T = cfg.T;
const tg = require('./_tg');
const capi = require('./_fb_capi');
const ALLOWED_ORIGINS_EXACT = new Set(cfg.ALLOWED_ORIGINS_EXACT);

function setCors(req, res) {
  const origin = req.headers.origin || '';
  const isAllowed =
    ALLOWED_ORIGINS_EXACT.has(origin) ||
    cfg.ALLOWED_ORIGIN_SUFFIX.some(s => origin.endsWith(s));
  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  return isAllowed;
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.headers['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'unknown';
}

async function sb(path, opts) {
  opts = opts || {};
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const r = await fetch(url + '/rest/v1/' + path, {
    method: opts.method || 'GET',
    headers: Object.assign({
      'apikey': key,
      'Authorization': 'Bearer ' + key,
      'Content-Type': 'application/json'
    }, opts.headers || {}),
    body: opts.body
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    console.warn('[order/sb]', path, r.status, t.slice(0, 200));
    return null;
  }
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}

async function checkRateLimit(ip, limit) {
  const r = await sb('rpc/check_and_increment_rate_limit', {
    method: 'POST',
    body: JSON.stringify({ p_ip: ip, p_endpoint: 'order', p_limit: limit })
  });
  return r || { allowed: true, skipped: true };
}

async function verifyTurnstile(token, ip) {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return { ok: true, skipped: true };
  if (!token) return { ok: false, error: 'captcha token missing' };
  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);
    if (ip) form.set('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: form
    });
    const data = await r.json();
    return { ok: !!data.success, errors: data['error-codes'] || [] };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// Кошик зберігає складений uid "base|colorCode" для кольорових товарів;
// у bg_products лише base-uid, тому перед перерахунком цін відрізаємо суфікс.
function baseUid(u) { return String(u || '').split('|')[0]; }

// Keep Showgirl regular prices authoritative for checkout.
const SHOWGIRL_SET_UIDS = {"sg-leo-black":true,"sg-leo-red":true,"sg-cow-pink":true,"sg-red-velvet":true,"sg-tension":true,"sg-bunny":true,"sg-pink-kiss":true,"sg-holographic-queen":true,"sg-blue-star":true,"sg-wild-lime":true};
function applyShowgirlSetPrices(result) {
  if (!result || !result.ok || !Array.isArray(result.breakdown)) return result;
  let total = 0;
  result.breakdown = result.breakdown.map(line => {
    const uid = String(line.uid || '').split('|')[0];
    const qty = parseInt(line.qty || 1, 10) || 1;
    const saleBasePrices = {"sg-leo-black":2000,"sg-leo-red":2000,"sg-cow-pink":2000,"sg-red-velvet":2000,"sg-tension":2000,"sg-bunny":2000,"sg-pink-kiss":2000,"sg-neck":370,"sg-garter":935,"sg-holographic-queen":2000,"sg-blue-star":2000,"sg-wild-lime":2000};
    if (saleBasePrices[uid]) {
      const regularPrice = saleBasePrices[uid];
      line = Object.assign({}, line, { unit_price: regularPrice, line_total: regularPrice * qty });
    }
    total += Number(line.unit_price || 0) * qty;
    return line;
  });
  result.total = total;
  return result;
}

async function recomputePrices(items) {
  const payload = items.map(it => ({
    uid: baseUid(it.uid),
    qty: parseInt(it.qty || 1, 10)
  }));
  const result = await sb('rpc/compute_order_total', {
    method: 'POST',
    body: JSON.stringify({ p_items: payload, p_table: T.PRODUCTS })
  });
  return applyShowgirlSetPrices(result);
}

// Серверна валідація промо-коду — повертає { valid, percent }.
async function validatePromoServer(code, subtotalUAH) {
  if (!code) return { valid: false, percent: 0 };
  const safe = String(code).toUpperCase().trim();
  if (!safe) return { valid: false, percent: 0 };
  const rows = await sb(T.PROMOS + '?code=eq.' + encodeURIComponent(safe) + '&active=eq.true&limit=1');
  if (!Array.isArray(rows) || !rows.length) return { valid: false, percent: 0 };
  const row = rows[0];
  if (row.expires_at && new Date(row.expires_at) < new Date()) return { valid: false, percent: 0 };
  if (row.min_total && Number(subtotalUAH) < Number(row.min_total)) return { valid: false, percent: 0 };
  return { valid: true, percent: Math.max(0, Math.min(100, parseInt(row.percent || 0, 10))) };
}

// Реплікує клієнтську логіку BUNDLE + PROMO.
function applyDiscounts(breakdown, bundlePct, promoPct) {
  bundlePct = Math.max(0, Math.min(100, Number(bundlePct) || 0));
  promoPct  = Math.max(0, Math.min(100, Number(promoPct)  || 0));
  let unitIdx = 0, total = 0;
  for (const line of breakdown) {
    const qty  = parseInt(line.qty || 1, 10);
    const unit = Number(line.unit_price);
    for (let i = 0; i < qty; i++) {
      unitIdx++;
      let u = unit;
      if (unitIdx >= 2 && bundlePct > 0) u = unit * (100 - bundlePct) / 100;
      if (promoPct > 0)                  u = u    * (100 - promoPct)  / 100;
      total += u;
    }
  }
  return Math.round(total * 100) / 100;
}

async function saveOrder(order) {
  const rows = await sb(T.ORDERS, {
    method: 'POST',
    headers: { 'Prefer': 'return=representation' },
    body: JSON.stringify(order)
  });
  return Array.isArray(rows) ? rows[0] : null;
}


// Якщо чекаут падає ПІСЛЯ вводу контактів — зберігаємо як заказ-«недооформлений»
// (status=new → дзеркалиться в CRM для прозвону). Дедуп по телефону за 1 год.
async function saveFailedCheckout(body, reason, total) {
  try {
    const phone = String(body.phone || '').slice(0, 40);
    if (!phone || !body.fio) return;
    const since = new Date(Date.now() - 3600 * 1000).toISOString();
    const dup = await sb(T.ORDERS + '?customer_phone=eq.' + encodeURIComponent(phone) +
      '&created_at=gte.' + encodeURIComponent(since) + '&select=id&limit=1');
    if (Array.isArray(dup) && dup.length) return;
    await saveOrder({
      number: 'BG-FAIL-' + Date.now().toString(36).toUpperCase(),
      customer_name: body.fio,
      customer_phone: phone,
      customer_email: body.email || null,
      delivery_type: body.delivery_type || 'np',
      delivery_city: body.city || '',
      delivery_branch: body.wh || '',
      payment_method: body.payment || 'card',
      payment_status: 'failed',
      items: body.items,
      total: total || 0,
      status: 'new',
      notes: 'САЙТ · ⚠ НЕ ПРОЙШЛО ОФОРМЛЕННЯ (' + reason + ') — передзвонити',
      session_id:  (typeof body.session_id  === 'string' ? body.session_id  : '').slice(0, 200)  || null,
      referrer:    (typeof body.referrer    === 'string' ? body.referrer    : '').slice(0, 2000) || null,
      landing_url: (typeof body.landing_url === 'string' ? body.landing_url : '').slice(0, 2000) || null,
    });
  } catch (e) { console.warn('[order/failed-checkout]', e.message); }
}

module.exports = async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const ip = getClientIp(req);
  const rl = await checkRateLimit(ip, cfg.RL.order);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retry_after || 60));
    return res.status(429).json({ ok: false, error: 'Too many requests' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); }
    catch (e) { return res.status(400).json({ ok: false, error: 'Invalid JSON' }); }
  }
  body = body || {};

  if (!body.fio || !body.phone) {
    return res.status(400).json({ ok: false, error: 'Missing fio/phone' });
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return res.status(400).json({ ok: false, error: 'Missing items' });
  }

  const stage = String(body.stage || 'final').toLowerCase();
  const isLead = stage === 'lead';

  const isShowgirl = body.items.some(item => String(item.uid || '').startsWith('sg-'));
  const isPostalOrder = !isLead && !isShowgirl;
  if (isShowgirl && body.items.some(item => !String(item.uid || '').startsWith('sg-'))) {
    return res.status(400).json({ ok: false, error: 'Оформи товари Baby Girl і Showgirl окремо.' });
  }
  if (isPostalOrder) {
    // Older checkout pages submit card/cod and then try to collect an online payment.
    if (body.payment && body.payment !== 'np') {
      return res.status(409).json({ ok: false, error: 'Тепер діє оплата на пошті. Онови сторінку й оформи замовлення.' });
    }
    body.payment = 'np';
  }
  const isBlackFriday = blackFriday.requested(body);
  const decemberOffer = isShowgirl && showgirlOffer.active();
  let bundlePctIn = isShowgirl ? (decemberOffer ? 50 : 10) : 0;
  if (isBlackFriday && isShowgirl) {
    return res.status(400).json({ ok: false, error: 'Акція Black Friday діє тільки для BabyGirl.' });
  }
  if (!isLead && isShowgirl && body.payment !== 'card') {
    return res.status(400).json({ ok: false, error: 'Showgirl: доступна лише повна оплата карткою.' });
  }

  if (!isLead) {
    const captcha = await verifyTurnstile(body.captchaToken, ip);
    if (!captcha.ok) {
      return res.status(403).json({ ok: false, error: 'Captcha failed', detail: captcha.errors || captcha.error });
    }
  }

  let priced = await recomputePrices(body.items);
  if (isBlackFriday) {
    priced = await blackFriday.apply(priced, sb, T.PRODUCTS);
    if (!priced) {
      return res.status(400).json({ ok: false, error: 'Не вдалося перевірити акційні ціни. Онови сторінку та спробуй ще раз.' });
    }
    if (body.expected_total != null && Number(body.expected_total) !== priced.total) {
      return res.status(409).json({ ok: false, error: 'Ціни змінилися. Онови сторінку та перевір кошик.' });
    }
    body.items = blackFriday.priceItems(body.items, priced);
  }
  let offerItems = null;
  let total = null;
  let subtotal = null;
  let appliedPromoCode = null;
  let appliedPromoPct  = 0;
  if (priced && priced.ok) {
    subtotal = Number(priced.total);
    // Серверно валідуємо промо (не довіряємо percent з фронту).
    const promoCode = isBlackFriday ? '' : String(body.promo_code || '').toUpperCase().trim();
    const wheelPromoCode = promoCode;
    const wheelPromoPct = isShowgirl && /^SHOW\\d+$/.test(wheelPromoCode)
      ? ({ SHOW05: 5, SHOW07: 7, SHOW08: 8 }[wheelPromoCode] || 0)
      : null;
    const promo = wheelPromoPct !== null
      ? { valid: wheelPromoPct > 0, percent: wheelPromoPct }
      : await validatePromoServer(promoCode, subtotal);
    if (promo.valid) {
      appliedPromoCode = String(body.promo_code || '').toUpperCase().trim();
      appliedPromoPct  = promo.percent;
    }
    const regularOffer = !isShowgirl && !isBlackFriday ? await priceBabyGirl(body.items, priced.breakdown, appliedPromoPct, sb, T.PRODUCTS) : null;
    if (!isShowgirl && !isBlackFriday && !regularOffer) return res.status(503).json({ error: 'Unable to verify the cart price. Please try again.' });
    if (regularOffer && regularOffer.bundleDiscount > 0) bundlePctIn = 40;
    if (regularOffer) offerItems = regularOffer.lines.map(line => ({ ...body.items[line.index], price: line.unit_price, qty: line.qty }));
    total = regularOffer ? regularOffer.total : applyDiscounts(decemberOffer ? showgirlOffer.priceLines(priced.breakdown, SHOWGIRL_SET_UIDS) : priced.breakdown, decemberOffer ? 0 : bundlePctIn, appliedPromoPct);
    if (!(total > 0)) total = subtotal;
  } else {
    if (!isLead && (!isShowgirl || body.payment === 'card')) {
      const fbTotal = (body.items || []).reduce(
        (s2, it) => s2 + (parseFloat(it.price) || 0) * (parseInt(it.qty || 1, 10)), 0);
      await saveFailedCheckout(body, 'price-verify', fbTotal);
      return res.status(400).json({ ok: false, error: 'Price verification failed' });
    }
    total = (body.items || []).reduce(
      (s, it) => s + (parseFloat(it.price) || 0) * (parseInt(it.qty || 1, 10)), 0
    );
    subtotal = total;
  }

  // BG-<base36-ts> — общий префикс для роутинга в shared Supabase Edge Function
  // wayforpay-webhook. Лавюхер шлёт numeric id, BG отличается префиксом BG-.
  const orderNum = (typeof body.num === 'string' && body.num) || ('BG-' + Date.now().toString(36).toUpperCase());

  // У notes коротко фіксуємо застосовану знижку для аудиту (без зміни схеми таблиці).
  const discountNote = isBlackFriday
    ? ' ' + blackFriday.NOTE + ' Black Friday · ' + (priced.original_total > total ? priced.original_total + ' → ' : '') + total + ' UAH'
    : (appliedPromoCode || bundlePctIn > 0)
    ? ' [discount: ' + (appliedPromoCode ? appliedPromoCode + '−' + appliedPromoPct + '%' : '')
        + (bundlePctIn > 0 ? (appliedPromoCode ? ' + ' : '') + 'bundle−' + bundlePctIn + '%' : '')
        + (subtotal ? ' · subtotal=' + subtotal + ' → total=' + total : '')
        + ']'
    : '';
  // Префикс "САЙТ" нужен CRM (loveyourhaire.vercel.app) — таблица orders.comment
  // мапится из bg_orders.notes через триггер bg_orders_mirror_to_orders.
  // CRM считает заказ сайтовым только если comment.startsWith("САЙТ"). Лиды не помечаем.
  const userComment = (body.comment || '').trim();
  const baseNotes = isLead
    ? 'abandoned-cart lead'
    : ('САЙТ' + (userComment ? ' · ' + userComment : ''));
  const paymentNote = isPostalOrder ? ' · Оплата на пошті'
    : (!isLead && total > 4000 ? ' · ПЕРЕДОПЛАТА 1500₴ (замовлення понад 4000₴)' : '');

  const orderRow = await saveOrder({
    number: orderNum,
    customer_name: body.fio,
    customer_phone: body.phone,
    customer_email: body.email || null,
    delivery_type: body.delivery_type || 'np',
    delivery_city: body.city || '',
    delivery_branch: body.wh || '',
    // The CRM mirror uses 'cod' for the full outstanding balance on unpaid orders.
    payment_method: isPostalOrder ? 'cod' : (body.payment || null),
    payment_status: isLead ? 'lead' : (isPostalOrder ? 'pay_on_delivery' : 'pending'),
    items: offerItems || body.items,
    total: total,
    status: isLead ? 'lead' : 'new',
    notes: baseNotes + paymentNote + discountNote,
    session_id:  (typeof body.session_id  === 'string' ? body.session_id  : '').slice(0, 200)  || null,
    referrer:    (typeof body.referrer    === 'string' ? body.referrer    : '').slice(0, 2000) || null,
    landing_url: (typeof body.landing_url === 'string' ? body.landing_url : '').slice(0, 2000) || null,
  });

  if ((isPostalOrder || isBlackFriday) && !orderRow) {
    return res.status(503).json({ ok: false, error: 'Не вдалося зберегти замовлення. Спробуй ще раз.' });
  }
  if (isLead) {
    return res.status(200).json({
      ok: true, stage: 'lead',
      order_num: orderNum,
      authoritative_total: total,
      message: 'Lead saved; CRM deferred until final stage.'
    });
  }

  // Postal orders have no payment callback to report the accepted order.
  if (isPostalOrder) {
    const lines = orderRow.items;
    capi.sendPurchaseFireAndForget({
      event_id: orderNum, order_id: orderNum, value: total, currency: 'UAH',
      content_ids: lines.map(item => item.uid),
      num_items: lines.reduce((sum, item) => sum + Number(item.qty || 1), 0),
      phone: orderRow.customer_phone, fio: orderRow.customer_name, city: orderRow.delivery_city,
      country: 'ua', event_source_url: orderRow.landing_url || ('https://' + cfg.SITE_DOMAIN + '/')
    });
  }

  // Telegram admin notify — fire-and-forget, не блокує response
  tg.fireAndForget(tg.notifyAdminNewOrder({
    stage: 'final',
    order_num: orderNum,
    fio: body.fio,
    phone: body.phone,
    city: body.city,
    wh: body.wh,
    payment: body.payment,
    total: total,
    items: body.items,
    comment: body.comment,
    referrer: body.referrer
  }));

  if (!cfg.KEYCRM.enabled || !process.env.KEYCRM_TOKEN) {
    return res.status(200).json({
      ok: true, stage: 'final', mock: !process.env.KEYCRM_TOKEN,
      order_num: orderNum,
      authoritative_total: total
    });
  }

  const pmCard = parseInt(process.env.KEYCRM_PM_CARD || '0', 10);
  const pmNp   = parseInt(process.env.KEYCRM_PM_NP   || '0', 10);
  const paymentMethodId = body.payment === 'card' ? pmCard : pmNp;

  const crmPayload = {
    source_id: parseInt(process.env.KEYCRM_SOURCE_ID || '1', 10),
    manager_comment: cfg.PROJECT_NAME + ' · ' + orderNum +
      (body.payment === 'np' ? ' · наложка' : ' · картка') +
      (!isPostalOrder && total > 4000 ? ' · передоплата 1500₴' : ''),
    buyer: { full_name: body.fio, phone: body.phone },
    shipping: {
      delivery_service_id: parseInt(process.env.KEYCRM_DS_NP || '1', 10),
      shipping_address_city: body.city || '',
      shipping_address_warehouse: body.wh || '',
      recipient_full_name: body.fio,
      recipient_phone: body.phone
    },
    payments: paymentMethodId ? [{
      payment_method_id: paymentMethodId,
      amount: total,
      status: 'not_paid',
      description: body.payment === 'card' ? 'Оплата карткою' : 'Наложений платіж'
    }] : [],
    products: (offerItems || body.items || []).map(it => {
      const line = priced && priced.breakdown
        ? priced.breakdown.find(b => b.uid === baseUid(it.uid))
        : null;
      const unit = offerItems ? it.price : line ? Number(line.unit_price) : (parseFloat(it.price) || 0);
      return {
        sku: String(it.uid || ''),
        name: it.title + (it.color_name ? ' / ' + it.color_name : '') + (it.size ? ' / р.' + it.size : ''),
        price: unit,
        quantity: parseInt(it.qty || 1, 10),
        picture: it.photo || null
      };
    })
  };

  try {
    const r = await fetch('https://openapi.keycrm.app/v1/order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': 'Bearer ' + process.env.KEYCRM_TOKEN
      },
      body: JSON.stringify(crmPayload)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      return res.status(r.status).json({ ok: false, error: data.message || 'KeyCRM error', details: data });
    }
    return res.status(200).json({
      ok: true, stage: 'final',
      order_num: orderNum,
      keycrm_id: data.id || null,
      authoritative_total: total
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
};
