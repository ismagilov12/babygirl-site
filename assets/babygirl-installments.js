(function () {
  'use strict';
  if (document.documentElement.lang !== 'uk') return;

  var PAYMENTS = 4;
  var codOnly = document.currentScript.hasAttribute('data-cod-only');
  var PRICE_SELECTOR = codOnly ? '.suit-launch__price' : '.card-meta, .suit-launch__price, .suits-price, #pmPrice';
  var scheduled = false;
  var money = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });
  var moneyWithCents = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function amount(text) {
    var value = Number(String(text || '').replace(/\s|\u00a0|\u202f/g, '').replace(/[^\d.,]/g, '').replace(',', '.'));
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  // Old prices are separate elements; never concatenate them with the sale price.
  function currentPrice(element) {
    if (!element) return 0;
    var copy = element.cloneNode(true);
    copy.querySelectorAll('.old, .pm-old, [data-bg-parts]').forEach(function (old) { old.remove(); });
    return amount(copy.textContent);
  }

  function show(price, anchor, variant) {
    if (!anchor) return;
    var badge = variant === 'modal'
      ? document.querySelector('#pm .bg-parts--modal[data-bg-parts]')
      : anchor.nextElementSibling;
    if (!badge || !badge.hasAttribute('data-bg-parts')) badge = null;
    if (!price) {
      if (badge) badge.remove();
      return;
    }
    var value = Math.round(price * 100 / PAYMENTS) / 100;
    var payment = (Number.isInteger(value) ? money : moneyWithCents).format(value);
    var signature = price + ':' + variant;
    if (badge && badge.dataset.bgParts === signature) return;
    if (!badge) {
      badge = document.createElement('div');
      var insertAfter = variant === 'modal' ? document.getElementById('pmCta') : anchor;
      (insertAfter || anchor).insertAdjacentElement('afterend', badge);
    }
    badge.dataset.bgParts = signature;
    badge.className = 'bg-parts bg-parts--' + variant;
    badge.setAttribute('aria-label', 'Оплата частинами: ' + PAYMENTS + ' платежі по ' + payment + ' гривень');
    if (variant === 'modal') {
      badge.innerHTML = '<div class="bg-parts__heading"><span class="bg-parts__heart" aria-hidden="true">♥</span>Оплата частинами<span class="bg-parts__tag">PAY IN 4</span></div>'
        + '<div class="bg-parts__amount"><b>' + payment + ' ₴</b><span>× ' + PAYMENTS + '</span></div>'
        + '<div class="bg-parts__banks">mono · ПриватБанк</div>';
    } else {
      badge.innerHTML = '<span class="bg-parts__heart" aria-hidden="true">♥</span><span>частинами <span class="bg-parts__plan"><b>' + payment + ' ₴</b> × ' + PAYMENTS + '</span></span>';
    }
  }

  function decorate() {
    scheduled = false;
    // The launch copy and image badge must use the same live catalog price.
    var catalog = window.D && window.D.all;
    var suit = Array.isArray(catalog) && catalog.find(function (product) {
      return product.uid === 'suit-baby-girl';
    });
    if (suit && suit.active !== false && Number(suit.price) > 0) {
      var suitPrice = money.format(Number(suit.price)) + ' ₴';
      var previousPrice = Number(suit.price_old) || 0;
      var onSale = previousPrice > Number(suit.price);
      var discount = onSale ? Math.round((1 - Number(suit.price) / previousPrice) * 100) : 0;
      var priceHtml = onSale
        ? '<del style="font-size:.55em;opacity:.7">' + money.format(previousPrice) + ' ₴</del> ' +
          '<span class="now">' + suitPrice + '</span> ' +
          '<b style="font-size:.5em;background:#ff4fa1;padding:4px 7px;border-radius:8px">−' + discount + '%</b>'
        : '<span class="now">' + suitPrice + '</span>';
      document.querySelectorAll('#suits .suit-launch__price').forEach(function (element) {
        if (element.innerHTML !== priceHtml) element.innerHTML = priceHtml;
      });
      var sticker = document.querySelector('#suits .suit-launch__price-sticker');
      var stickerText = suitPrice + (onSale ? ' · −' + discount + '%' : '');
      if (sticker && sticker.textContent !== stickerText) sticker.textContent = stickerText;
    }
    if (codOnly) return;
    document.querySelectorAll('.card').forEach(function (card) {
      var price = card.querySelector('.card-price:not(.old)');
      show(currentPrice(price), card.querySelector('.card-meta'), 'card');
    });
    document.querySelectorAll('.suit-launch__price, .suits-price').forEach(function (price) {
      show(currentPrice(price.querySelector('.now') || price), price, 'featured');
    });
    var modalPrice = document.getElementById('pmPrice');
    if (modalPrice) show(currentPrice(modalPrice), modalPrice.closest('.pm-price'), 'modal');
  }

  function relevant(record) {
    var target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
    if (target && target.closest('[data-bg-parts]')) return false;
    if (target && target.closest(PRICE_SELECTOR)) return true;
    return Array.prototype.some.call(record.addedNodes, function (node) {
      return node.nodeType === 1 && !node.hasAttribute('data-bg-parts') &&
        (node.matches(PRICE_SELECTOR) || !!node.querySelector(PRICE_SELECTOR));
    });
  }

  function boot() {
    decorate();
    new MutationObserver(function (records) {
      if (!scheduled && records.some(relevant)) {
        scheduled = true;
        requestAnimationFrame(decorate);
      }
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();

(function () {
  'use strict';
  function bootSuitVideo() {
    var section = document.getElementById('suits');
    var gallery = document.getElementById('suitsGallery');
    var frame = document.getElementById('suitsHeroButton');
    var hero = document.getElementById('suitsHero');
    if (!section || !gallery || !frame || !hero) return;
    var preview = null;
    function isVideo(url) { return /\.(mp4|webm|mov)([?#]|$)/i.test(url || ''); }
    function reset() {
      if (preview) { preview.pause(); preview.remove(); preview = null; }
      hero.style.display = '';
    }
    function decorate() {
      gallery.querySelectorAll('.suit-launch__thumb').forEach(function (thumb) {
        if (!isVideo(thumb.dataset.photo) || thumb.dataset.videoReady) return;
        thumb.dataset.videoReady = '1';
        thumb.setAttribute('aria-label', 'Відтворити відео костюма');
        thumb.style.position = 'relative';
        thumb.textContent = '';
        var clip = document.createElement('video');
        clip.src = thumb.dataset.photo + '#t=0.1';
        clip.muted = true; clip.playsInline = true; clip.preload = 'metadata';
        clip.style.cssText = 'width:100%;height:100%;object-fit:cover;pointer-events:none';
        var play = document.createElement('span');
        play.textContent = '▶'; play.setAttribute('aria-hidden', 'true');
        play.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;color:white;font-size:28px;text-shadow:0 1px 5px #000;pointer-events:none';
        thumb.append(clip, play);
      });
    }
    section.addEventListener('click', function (event) {
      if (preview && event.target === preview) { event.stopImmediatePropagation(); return; }
      var thumb = event.target.closest('.suit-launch__thumb');
      if (thumb && isVideo(thumb.dataset.photo)) {
        event.preventDefault(); event.stopImmediatePropagation();
        reset();
        gallery.querySelectorAll('.suit-launch__thumb').forEach(function (item) { item.classList.toggle('on', item === thumb); });
        hero.style.display = 'none';
        preview = document.createElement('video');
        preview.className = 'suit-launch__main';
        preview.controls = true; preview.playsInline = true; preview.muted = true; preview.loop = true;
        preview.setAttribute('aria-label', 'Відео Baby Girl Oversized Suit');
        preview.src = thumb.dataset.photo; frame.appendChild(preview);
        var playing = preview.play(); if (playing) playing.catch(function () {});
      } else if (thumb || event.target.closest('[data-suit-color]')) reset();
    }, true);
    section.addEventListener('keydown', function (event) {
      if (preview && event.target === preview) event.stopImmediatePropagation();
    }, true);
    new MutationObserver(function () { reset(); decorate(); }).observe(gallery, { childList: true });
    decorate();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSuitVideo, { once: true });
  else bootSuitVideo();
})();


(function () {
  'use strict';
  var HOODIE_MEASURE_PHOTO = 'assets/hoodie-size-guide-ua.webp';
  var scheduled = false;

  function isHoodie(product) {
    return !!product && product.active !== false && product.family === 'hoodie';
  }
  function withPhoto(value, fallback) {
    var list = Array.isArray(value) ? value.filter(Boolean) : [];
    if (!list.length && fallback) list.push(fallback);
    if (list.indexOf(HOODIE_MEASURE_PHOTO) < 0) list.push(HOODIE_MEASURE_PHOTO);
    return list;
  }
  function catalog() {
    return window.D && Array.isArray(window.D.all) ? window.D.all : [];
  }
  function currentUid() {
    try { return new URL(window.location.href).searchParams.get('p') || ''; }
    catch (e) { return ''; }
  }
  function currentProduct() {
    var uid = currentUid();
    return catalog().find(function (product) { return product.uid === uid; }) || null;
  }
  function currentIsHoodie() {
    var product = currentProduct();
    if (isHoodie(product)) return true;
    var uid = currentUid();
    return /^hoodie-/.test(uid);
  }
  function ensureCatalogPhotos() {
    catalog().forEach(function (product) {
      if (!isHoodie(product)) return;
      product.photos = withPhoto(product.photos, product.photo_main);
      if (Array.isArray(product.colors)) product.colors.forEach(function (color) {
        color.photos = withPhoto(color.photos, color.photo);
      });
    });
  }
  function measurementThumb() {
    var thumbs = document.getElementById('pmThumbs');
    if (!thumbs) return null;
    return Array.prototype.find.call(thumbs.querySelectorAll('.pm-thumb'), function (thumb) {
      var image = thumb.querySelector('img');
      var src = image ? (image.getAttribute('src') || '') : '';
      return src.indexOf(HOODIE_MEASURE_PHOTO) >= 0;
    }) || null;
  }
  function refreshColorGallery() {
    var active = document.querySelector('#pmColors .pm-color.active');
    if (!active || active.dataset.hoodieGuideRefresh === '1') return false;
    active.dataset.hoodieGuideRefresh = '1';
    active.click();
    return true;
  }
  function syncHoodieButton() {
    scheduled = false;
    var button = document.getElementById('pmMeasurements');
    var product = currentProduct();
    if (!button || !currentIsHoodie()) return;
    ensureCatalogPhotos();
    var thumb = measurementThumb();
    if (!thumb && refreshColorGallery()) return;
    button.hidden = !thumb;
    if (thumb) button.dataset.idx = thumb.dataset.idx || '';
    else button.removeAttribute('data-idx');
  }
  function scheduleSync() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(syncHoodieButton);
  }
  function bootHoodieMeasurements() {
    ensureCatalogPhotos();
    var button = document.getElementById('pmMeasurements');
    if (button && !button.dataset.hoodieMeasurements) {
      button.dataset.hoodieMeasurements = '1';
      button.addEventListener('click', function (event) {
        if (!currentIsHoodie()) return;
        var thumb = measurementThumb();
        if (!thumb) {
          ensureCatalogPhotos();
          refreshColorGallery();
          thumb = measurementThumb();
        }
        if (!thumb) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        thumb.click();
        requestAnimationFrame(function () {
          var stage = document.getElementById('pmStage');
          if (stage) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }, true);
    }
    var thumbs = document.getElementById('pmThumbs');
    if (thumbs) new MutationObserver(scheduleSync).observe(thumbs, { childList: true, subtree: true });
    document.addEventListener('click', function (event) {
      if (event.target.closest('.card, .pm-color, #pmClose')) scheduleSync();
    }, true);
    scheduleSync();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootHoodieMeasurements, { once: true });
  else bootHoodieMeasurements();
})();


(function () {
  'use strict';
  var GUIDE = 'assets/size-long.webp';
  var scheduled = false;
  function isLong() {
    var uid = '';
    try { uid = new URL(window.location.href).searchParams.get('p') || ''; } catch (e) {}
    return /^long-/.test(uid) || /-long$/.test(uid);
  }
  function guideThumb() {
    return Array.prototype.find.call(document.querySelectorAll('#pmThumbs .pm-thumb'), function (thumb) {
      var img = thumb.querySelector('img');
      return !!img && (img.getAttribute('src') || '').indexOf(GUIDE) >= 0;
    });
  }
  function showGuide() {
    var previous = document.activeElement;
    var dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Заміри подовженої футболки');
    dialog.style.cssText = 'padding:0;border:3px solid #111;border-radius:18px;max-width:94vw;max-height:92vh;background:#fff0f8;overflow:auto';
    var close = document.createElement('button');
    close.type = 'button'; close.textContent = '✕';
    close.setAttribute('aria-label', 'Закрити заміри');
    close.style.cssText = 'position:sticky;top:8px;display:block;margin:8px 8px 0 auto;width:42px;height:42px;border:2px solid #111;border-radius:50%;background:#ffe443;font-size:24px;cursor:pointer';
    var image = document.createElement('img');
    image.src = GUIDE; image.alt = 'Заміри подовженої футболки Baby Girl';
    image.style.cssText = 'display:block;max-width:88vw;max-height:78vh;object-fit:contain;margin:auto';
    dialog.append(close, image);
    close.addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function () { dialog.remove(); if (previous) previous.focus(); });
    document.body.appendChild(dialog); dialog.showModal();
  }
  function sync() {
    scheduled = false;
    var button = document.getElementById('pmMeasurements');
    if (!button || !isLong()) return;
    if (button.hidden) button.hidden = false;
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true; requestAnimationFrame(sync);
  }
  function boot() {
    var button = document.getElementById('pmMeasurements');
    if (!button) return;
    button.addEventListener('click', function (event) {
      if (!isLong()) return;
      event.preventDefault(); event.stopImmediatePropagation();
      var thumb = guideThumb();
      if (thumb) {
        thumb.click();
        requestAnimationFrame(function () {
          var stage = document.getElementById('pmStage');
          if (stage) stage.scrollIntoView({behavior:'smooth',block:'start'});
        });
      } else showGuide();
    }, true);
    var thumbs = document.getElementById('pmThumbs');
    if (thumbs) new MutationObserver(schedule).observe(thumbs, {childList:true,subtree:true});
    new MutationObserver(schedule).observe(button, {attributes:true,attributeFilter:['hidden']});
    document.addEventListener('click', function (event) {
      if (event.target.closest('.card, .pm-color, #pmClose')) schedule();
    }, true);
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
