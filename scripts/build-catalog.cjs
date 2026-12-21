const { isLongTee, longTeePrice } = require('../api/_long-tees');
const {spawnSync}=require('node:child_process');
// Storefront publication must not depend on historical database releases.
// Run those explicitly with RUN_CATALOG_MAINTENANCE=1 when catalog maintenance is intended.
if(process.env.RUN_CATALOG_MAINTENANCE!=='1'){
 const fs=require('node:fs');
 const vm=require('node:vm');
 const hiddenProducts = [
  ...require('../data/hidden-poster-tees.json'),
  'tee-showgirls', 'tee-damn-im-cute',
  'hoodie-social-club', 'hoodie-bad-girls-club', 'hoodie-too-sexy-stress',
  'hoodie-karma-baby-karma', 'hoodie-digital-riot',
  'hoodie-clear', 'hoodie-baby-girl-dtf-20261027', 'puff-bag',
  'baby-girl-sexy-set-gothic-black',
  'baby-girl-sexy-set-varsity-black',
  'baby-girl-sexy-set-bubble-black',
  'baby-girl-sexy-set-bubble-white',
  'baby-girl-sexy-set-varsity-white',
  'baby-girl-sexy-set-gothic-white'
 ];
 const hiddenMarker = 'var STOREFRONT_HIDDEN = {';
 const hiddenEntries = hiddenProducts.map(uid => JSON.stringify(uid) + ':1').join(', ');
 const hiddenHeader = hiddenMarker + '\n    ' + hiddenEntries + ',';
 const galleryMarker = "      if (p.uid === 'soft-rebel') p.family = 'tee';";
 const plateTransitionMarker = `        } else if (grp === 'hoodie' && lastFam){`;
 const plateTransition = `        } else if (grp === 'plate' && lastFam){
          unit = '<span class="marquee-item">BABY GIRL ПОСУД</span>'
               + '<span class="marquee-emoji">🎀</span>'
               + '<span class="marquee-item">ТАРІЛКИ ТА ЧАШКИ</span>'
               + '<span class="marquee-emoji">☕</span>'
               + '<span class="marquee-item">HOME COLLECTION</span>'
               + '<span class="marquee-emoji">💗</span>';
`;
 const videoCheckMarker = `      // Відео не валідуємо через new Image() — вважаємо доступним; <video> сам сховається при помилці
      if (pmIsVideo(url)) return Promise.resolve(true);`;
 const teeSaleMarker = `  applyHoodieSeasonSale(D.all);`;
 const teeSaleInject = `  // Акція на звичайні футболки: стара ціна 2100 ₴, нова ціна 1500 ₴.
  function applyRegularTeeSale(products){
    const isLongTee = ${isLongTee.toString()};
    var families = {tee:1, icons:1, 'self-love':1, 'soft-rebel':1};
    (Array.isArray(products) ? products : []).forEach(function(p){
      if (!p || p.active === false) return;
      if (isLongTee(p)) {
        p.price = ${longTeePrice};
        p.price_old = null;
        return;
      }
      if (p.uid === 'baby-girl' || !families[p.family]) return;
      p.price_old = 2100;
      p.price = 1500;
    });
  }
  applyRegularTeeSale(D.all);`;
 const teeSaleRefreshMarker = `      applyHoodieSeasonSale(D.all);
      renderGrid();`;
 const teeSaleRefresh = `      applyHoodieSeasonSale(D.all);
      applyRegularTeeSale(D.all);
      renderGrid();`;
 const videoCheck = `      // Перевіряємо відео окремо: пошкоджений MP4 не має залишати порожній слайд у Safari/iPhone.
      if (pmIsVideo(url)) return new Promise(function(resolve){
        var video = document.createElement('video');
        var done = false;
        var t = setTimeout(function(){ if (!done){ done = true; resolve(false); } }, 9000);
        function finish(ok){
          if (done) return;
          done = true;
          clearTimeout(t);
          video.removeAttribute('src');
          try { video.load(); } catch(e){}
          resolve(ok);
        }
        video.preload = 'metadata';
        video.muted = true;
        video.playsInline = true;
        video.onloadedmetadata = function(){ finish(video.duration > 0 && isFinite(video.duration)); };
        video.onerror = function(){ finish(false); };
        video.src = url;
        try { video.load(); } catch(e){ finish(false); }
      });`;
 const oneNightGallery = `      if (p.uid === 'hoodie-one-night-only'){
        var removedPhoto = 'assets/hoodie-new-one-night-only-flat-black.webp';
        p.photos = (p.photos || []).filter(function(url){ return url !== removedPhoto; });
        (p.colors || []).forEach(function(color){
          if (Array.isArray(color.photos)){
            color.photos = color.photos.filter(function(url){ return url !== removedPhoto; });
          }
          if (color.photo === removedPhoto) color.photo = (color.photos || [])[0] || p.photos[0];
        });
        if (p.photo_main === removedPhoto) p.photo_main = p.photos[0];
      }
`;
 const teePhotos = `      var campaign = {
        'tee-pizdets': { ids: [3441, 3442, 3443, 3444, 3448, 3449, 3453, 3454] },
        'tee-pokhui': { ids: [3445, 3446, 3447] },
        'tee-ya-ne-yibu': { ids: [3367, 3451] },
        'eminem': { color: 'pink', ids: [185, 186] },
        'pamela-90s': { color: 'black', ids: [978] }
      }[p.uid];
      if (campaign){
        var newPhotos = campaign.ids.map(function(id){ return 'assets/tee-campaign-' + id + '.webp'; });
        var existingPhotos = (Array.isArray(p.photos) && p.photos.length ? p.photos : [p.photo_main]).filter(Boolean);
        p.photos = Array.from(new Set(existingPhotos.concat(newPhotos)));
        (p.colors || []).forEach(function(color){
          if (campaign.color && color.code !== campaign.color) return;
          var photos = Array.isArray(color.photos) && color.photos.length ? color.photos : [color.photo].concat(existingPhotos);
          color.photos = Array.from(new Set(photos.filter(Boolean).concat(newPhotos)));
        });
      }
`;
 const babyDollBettyBack = `      if (p.uid === 'hoodie-baby-doll-betty-black'){
        var backPhoto = 'assets/hoodie-new-baby-doll-betty-flat-back-black.webp';
        var productPhotos = (Array.isArray(p.photos) ? p.photos : [p.photo_main]).filter(Boolean);
        p.photos = Array.from(new Set(productPhotos.concat(backPhoto)));
        (p.colors || []).forEach(function(color){
          if (color.code !== 'black') return;
          var colorPhotos = Array.isArray(color.photos) && color.photos.length ? color.photos : [color.photo].concat(productPhotos);
          color.photos = Array.from(new Set(colorPhotos.filter(Boolean).concat(backPhoto)));
        });
      }
`;
 for(const file of ['index.html','en.html']){
  const source = fs.readFileSync(file,'utf8');
  if (source.split(hiddenMarker).length !== 2) throw new Error('Storefront visibility list missing in ' + file);
  if (source.split(galleryMarker).length !== 2) throw new Error('Storefront gallery normalization missing in ' + file);
  const withVisibility = source.includes(hiddenHeader) ? source : source.replace(hiddenMarker, hiddenHeader);
  const withOneNightGallery = withVisibility.includes(oneNightGallery) ? withVisibility
   : withVisibility.replace(galleryMarker, oneNightGallery + galleryMarker);
  const withTeePhotos = withOneNightGallery.includes(teePhotos) ? withOneNightGallery
   : withOneNightGallery.replace(oneNightGallery, oneNightGallery + teePhotos);
  const withBabyDollBettyBack = withTeePhotos.includes(babyDollBettyBack) ? withTeePhotos
   : withTeePhotos.replace(teePhotos, teePhotos + babyDollBettyBack);
  if (withBabyDollBettyBack.split(plateTransitionMarker).length !== 2) throw new Error('Plate transition marker missing in ' + file);
  if (withBabyDollBettyBack.split(videoCheckMarker).length !== 2) throw new Error('Video validation marker missing in ' + file);
  if (withBabyDollBettyBack.split(teeSaleMarker).length < 2) throw new Error('T-shirt sale marker missing in ' + file);
  if (withBabyDollBettyBack.split(teeSaleRefreshMarker).length !== 2) throw new Error('T-shirt sale refresh marker missing in ' + file);
  const withPlateTransition = withBabyDollBettyBack.includes(plateTransition)
   ? withBabyDollBettyBack : withBabyDollBettyBack.replace(plateTransitionMarker, plateTransition + plateTransitionMarker);
  const withVideoCheck = withPlateTransition.includes(videoCheck)
   ? withPlateTransition : withPlateTransition.replace(videoCheckMarker, videoCheck);
  const withTeeSale = withVideoCheck.includes(teeSaleInject)
   ? withVideoCheck : withVideoCheck.replace(teeSaleMarker, teeSaleMarker + '\n' + teeSaleInject);
  const withSale = withTeeSale.includes(teeSaleRefresh)
   ? withTeeSale : withTeeSale.replace(teeSaleRefreshMarker, teeSaleRefresh);
  const galleryUpdates = `      var media = {
        'eminem': ['assets/eminem-pamela-playboy-1217.mp4', 'assets/eminem-tee-pool-1217.mp4'],
        'pamela-90s': ['assets/eminem-pamela-playboy-1217.mp4'],
        'playboy': ['assets/eminem-pamela-playboy-1217.mp4'],
        'long-eminem': ['assets/eminem-tee-pool-1217.mp4'],
        'skater-girl': ['assets/skater-girl-1217.mp4'],
        'soft-rebel': ['assets/soft-rebel-6735.mp4'],
        'long-soft-rebel': ['assets/soft-rebel-long-beach.webp', 'assets/soft-rebel-long-beach.mp4'],
        'tee-too-sexy-stress': ["assets/too-sexy-pink-beach-1.webp","assets/too-sexy-pink-beach-2.webp","assets/too-sexy-pink-beach-3.webp"]
      }[p.uid];
      if (Array.isArray(media)) {
        function addMedia(photos, cover) {
          var gallery = (photos || []).filter(function(url){ return url && !media.includes(url); });
          if (!gallery.length && cover) gallery.push(cover);
          gallery.splice(1, 0, ...media);
          return gallery;
        }
        p.photos = addMedia(p.photos, p.photo_main);
        (p.colors || []).forEach(function(color){
          if (p.uid === 'tee-too-sexy-stress' && color.code !== 'pink') return;
          if (color.photos && color.photos.length) color.photos = addMedia(color.photos, color.photo);
        });
      }`;
  const html = withSale.includes(galleryUpdates) ? withSale
   : withSale.replace(galleryMarker, galleryMarker + '\n' + galleryUpdates);
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
   if(/\bsrc\s*=/.test(match[1])||!match[2].trim())continue;
   if(/application\/(?:ld\+)?json/.test(match[1]))JSON.parse(match[2]);
   else if(!/type\s*=\s*["']module["']/.test(match[1]))new vm.Script(match[2],{filename:file});
  }
  fs.writeFileSync(file, html);
 }
 const checked=spawnSync(process.execPath,['--check','assets/babygirl-installments.js'],{stdio:'inherit'});
 if(checked.error)throw checked.error;
 if(checked.status!==0)process.exit(checked.status||1);
 const release=spawnSync(process.execPath,['scripts/release-tee-price-2100.cjs'],{stdio:'inherit'});
 if(release.error)throw release.error;
 if(release.status!==0)process.exit(release.status||1);
 console.log('Storefront validation passed; historical catalog maintenance is opt-in.');
 process.exit(0);
}
const steps=[["scripts/hide-requested-hoodies.cjs"],["--check","assets/babygirl-installments.js"],["scripts/add-suit-video.cjs"],["scripts/seed-bad-baby-long.cjs"],["scripts/price-tee-hoodie-plus135.cjs"],["scripts/price-tops-plus135.cjs"],["scripts/update-bb-price-barb-photo.cjs"],["scripts/update-too-sexy-description.cjs"],["scripts/update-eminem-description.cjs"],["scripts/update-pamela90s-description.cjs"],["scripts/update-tee-footers-pink-hoodie.cjs"],["scripts/update-pokhui-description.cjs"],["scripts/update-zen-pokhui-description.cjs"],["scripts/update-pizdets-description.cjs"],["scripts/hide-good-boy.cjs"],["scripts/update-amy-life-playboy-descriptions.cjs"],["scripts/update-bad-baby-descriptions.cjs"],["scripts/add-bad-baby-shared-video.cjs"],["scripts/update-doja-description.cjs"],["scripts/update-beavis-description.cjs"],["scripts/update-pillow-onlyfans-descriptions.cjs"],["scripts/update-badgirls-description.cjs"],["scripts/update-pornstar-crop-description.cjs"],["scripts/update-long-tee-descriptions.cjs"],["scripts/remove-pamela-skirt.cjs"],["scripts/copy-pamela-long-gallery.cjs"],["scripts/remove-pamela-cap-standard.cjs"],["scripts/remove-too-sexy-missing-video.cjs"],["scripts/add-too-sexy-video.cjs"],["scripts/add-tee-measurements.cjs"]];
steps.unshift(
 ["scripts/seed-damn-im-cute-tee.cjs"],
 ["scripts/seed-hoodie-collection.cjs"],
 ["scripts/migrate-showgirl-price-2000.cjs"]
);
steps.push(["scripts/seed-tableware.cjs"]);
steps.push(["scripts/price-suit-sale-4500.cjs"]);
for(const args of steps){
 const result=spawnSync(process.execPath,args,{stdio:'inherit',env:process.env});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status||1);
}
