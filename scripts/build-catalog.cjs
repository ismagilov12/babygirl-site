const { isLongTee, longTeePrice } = require('../api/_long-tees');
const {spawnSync}=require('node:child_process');
// Storefront publication must not depend on historical database releases.
// Run those explicitly with RUN_CATALOG_MAINTENANCE=1 when catalog maintenance is intended.
if(process.env.RUN_CATALOG_MAINTENANCE!=='1'){
 const fs=require('node:fs');
 const vm=require('node:vm');
 const hiddenProducts = [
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
  const catalogHtml = withSale.includes(galleryUpdates) ? withSale
   : withSale.replace(galleryMarker, galleryMarker + '\n' + galleryUpdates);
  const html = withTeeStories(catalogHtml, file);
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

// Product stories by UID, Ukrainian and English. The catalog supplies specs separately.
function withTeeStories(html, file) {
  const stories = {
    "soft-rebel": ["Спершу помічаєш рожевий носик. Потім блиск камінців у септумі. А коли киця показує язика, знаходиш ще один пірсинг. Додай срібні кільця у вуха — тепер ви схожі.","First you see the pink nose. Then the stones in her septum ring catch the light. She sticks out her tongue and there’s another piercing. Put on your silver hoops. Now you match."],
    "tee-ya-ne-yibu": ["Глибокий вдих. Повільний видих. «Я не їбу». У нашій версії ранкової медитації всього три слова. Надягай, коли груповий чат прокинувся раніше за тебе.","Deep breath in. Slow breath out. The Ukrainian on this tee means “I have no fucking idea.” Our morning mantra for days when the group chat wakes up before you do."],
    "tee-pizdets": ["У квітковій крамниці запитали, що написати на листівці. Одного слова вистачило. Рожеві троянди й метелик дісталися тобі, а «Піздець» — усім, хто питає, як минув тиждень.","The florist asked what to write on the card. One word did it. Pink roses and a butterfly for you. “Піздець” (a total shitshow) for everyone asking how your week went."],
    "tee-pokhui": ["Десь між третьою правкою і п’ятим «а що люди скажуть?» з’явився поні. Прискакав на рожевій хмаринці й приніс відповідь. Носи під строгий жакет. На важливих зустрічах розстібай.","Somewhere between the third revision and the fifth “what will people think?” a pony rode in on a pink cloud. His answer, in Ukrainian, is “I don’t give a fuck.” Wear under a blazer. Unbutton as needed."],
    "tee-too-sexy-stress": ["«Можна тебе на хвилинку?» Ти вже біля моря, босоніж, із джинсовими шортами в піску. Відповідь набрана великими червоними літерами. Залишилося надіслати селфі.","“Got a minute?” You’re barefoot by the water, sand in the pockets of your denim shorts. Your reply is already typed out in big red letters. Send a selfie."],
    "eminem": ["У нульових із такого журналу довелося б вирвати сторінку. Портрет Емінема — на стіну, зізнання в коханні — на звороті. Тепер твій перший краш їздить із тобою. Особливо пасує до потертих джинсів.","Back then you’d tear the page out, write a love letter on the back and pin Eminem to your bedroom wall. Now your first crush gets to come along. Best with well-worn denim."],
    "pamela-90s": ["У «Барб Вайр» Памела носить чорну шкіру так, ніби народилася в ній. Ми залишили шкіру на кіноафіші й перенесли її на м’який трикотаж. До цього кадру проситься вузька оправа й блиск для губ.","Pamela wears black leather like a second skin in Barb Wire. We kept the leather on the poster and put the poster on soft jersey. Add slim sunglasses and a fresh coat of lip gloss."],
    "tee-fifth-element": ["Уяви, що в дах твого таксі щойно впала Лілу. Тепер у тебе є план на вечір і дуже вдалий привід вдягнути помаранчеве. Почни з маленької сумки в тон її волоссю на кіноафіші.","Leeloo just crashed through the roof of your cab. Suddenly you’ve got plans for tonight and a very good reason to wear orange. Start with a tiny bag to match her hair."],
    "tee-mj-yokohama": ["Квиток загубився, а концертна афіша з Йокогами досі висить на стіні. Варто побачити ім’я Майкла Джексона, і нога вже відбиває ритм. Білі шкарпетки й чорні лофери тут майже обов’язкові.","The ticket’s gone. The Yokohama poster is still on the wall. One look at Michael Jackson’s name and your foot starts keeping time. White socks and black loafers feel almost compulsory."],
    "tee-pretty-woman-pink": ["Вів’єн на мить завмерла в чорно-білому кадрі. Хтось дістав із сумочки рожеву помаду й підписав фото. Так виглядає наша улюблена версія «Красуні». Відтінок для губ уже підібрано.","Vivian, caught for a second in black and white. The pink title looks like someone signed the photo with a lipstick straight out of her purse. There’s your lip colour for tonight."],
    "tee-pretty-woman-cinema": ["Вона повертається до бутика з оберемком пакетів. Ти вже знаєш, що Вів’єн зараз скаже, і все одно усміхаєшся. Кольорова афіша «Красуні» особливо пасує до високих чобіт і дуже хорошого настрою.","She walks back into the boutique, shopping bags in hand. You know Vivian’s next line by heart and you still grin. Wear the full-colour Pretty Woman poster with tall boots and excellent timing."],
    "tee-mj-bad-1987": ["1987-й. На обкладинці Bad стільки ремінців і металу, що прикраси можна залишити вдома. Випусти футболку поверх чорних джинсів, щоб усі деталі образу Майкла залишилися в кадрі.","1987. There’s enough hardware on Michael’s Bad cover to give your jewellery the night off. Wear it loose over black jeans so every last buckle stays in the picture."],
    "tee-rugrats-bedtime": ["Дорослі вимкнули світло. Нарешті можна починати вечірку. Обкладинка Bedtime Bash повертає в ті ночі, коли ви з подругою прикидалися, що спите, а потім сміялися в подушки до ранку.","The grown-ups turned out the lights. Finally, the party can start. The Bedtime Bash cover takes us back to fake sleeping and laughing into our pillows until sunrise."],
    "tee-mj-boys-girls": ["Уяви маленький кіоск із пресою в Парижі. Ти ще не читаєш французькою, але вже витрачаєш усі кишенькові на Boys et Girls. Заради однієї обкладинки з Майклом. Ось вона.","Picture a little Paris newsstand. You can’t read French yet, but there goes your pocket money on Boys et Girls. All for that one cover with Michael. Here it is."],
    "tee-leon-cinema": ["Каре, чокер і вазон, який Матильда не могла залишити. У «Леоні» ці дрібниці розповідають про неї більше за будь-які репліки. Підхопи одну з них тонкою чорною стрічкою на шиї.","A bob, a choker and the plant Mathilda couldn’t leave behind. In Léon, little things tell her story. Pick up the thread with a narrow black ribbon around your neck."],
    "tee-kill-bill-vol-1": ["Усе почалося зі списку імен. У нашому списку на сьогодні — жовто-чорна афіша «Убити Білла», шкіряна спідниця й кеди, у яких легко втекти з невдалого побачення.","It started with a list of names. Today we’re ticking off a yellow and black Kill Bill poster, a leather skirt and trainers for a quick getaway if the date goes south."],
    "tee-titanic-cinema": ["У кінозалі гасне світло. Подруга шепоче, що цього разу точно не плакатиме. На афіші Джек обіймає Роуз, і ти вже дістаєш серветки на двох. Найкращий принт для спільного походу в кіно.","The lights go down. Your best friend swears she won’t cry this time. Jack’s holding Rose on the poster and you’re already reaching for tissues for two. Wear it to your next cinema date."],
    "tee-friends-classic": ["Одна серія перед сном. За три години ти все ще на дивані з шістьма друзями з Нью-Йорка. Темно-синій кадр легко подружити з улюбленими джинсами, коли нарешті вийдеш на каву.","One episode before bed. Three hours later you’re still on the couch with six friends from New York. The navy print goes beautifully with old blue jeans when you finally head out for coffee."],
    "tee-casper-cinema": ["У старому особняку виявилося зовсім не страшно. Там жив Каспер, і він хотів запросити тебе на танець. Носи цю кіноафішу з легкою спідницею, яка красиво кружляє.","The old mansion wasn’t scary after all. Casper lived there, and he wanted to ask you to dance. Give this movie poster a skirt that twirls."],
    "tee-friends-color": ["У кожній компанії є людина, яка збирає всіх за одним столом. Якщо ти вже пишеш «у суботу в мене?», це твоя футболка. Фіолетовий і помаранчевий нагадують про двері Моніки й диван у Central Perk.","Every group has someone who gets everyone around the same table. If you’re already typing “mine on Saturday?”, this one’s yours. Purple for Monica’s door, orange for the couch at Central Perk."],
    "tee-amy-winehouse": ["Стрілки вийшли трохи різні. Ти тягнешся за ватною паличкою, але тут у навушниках починає співати Емі. І раптом обидві ідеальні. Великий фотопринт спереду, маленька деталь на спині.","Your eyeliner wings don’t quite match. You reach for a cotton bud, Amy starts singing in your headphones and suddenly both wings are perfect. A full portrait up front, a small detail on the back."],
    "tee-life-sucks": ["Після найгіршого побачення в сезоні ти пишеш подрузі «Life sucks». Вона дописує другу половину фрази. Ви смієтеся до сліз, а в тебе є готовий принт. Вдягай на наступне побачення.","After the worst date of the season, you text your best friend “Life sucks.” She finishes the sentence. You’re both in tears laughing. We put the whole exchange on a tee for your next date."],
    "tee-basic-instinct": ["Біла сукня, холодне світло й кілька секунд тиші. У кімнаті повно детективів, а допит веде Кетрін. До афіші «Основного інстинкту» додай білосніжні штани й залиш останнє слово за собою.","A white dress, cold light and a few seconds of silence. A room full of detectives and Catherine is the one running the interview. Pair Basic Instinct with crisp white trousers and have the last word."],
    "tee-tom-jerry-double-trouble": ["Ви з подругою посварилися через останній шматок піци. За хвилину вже разом тікаєте від того, кому він належав. Том і Джеррі на обкладинці Double Trouble чудово знають цю схему.","You fight with your best friend over the last slice of pizza. A minute later you’re both running from the person it belonged to. Tom and Jerry know the drill. Double Trouble, straight off the comic cover."],
    "tee-sex-and-the-city": ["Керрі сіла б за колонку. Ти записуєш подругам голосове на сім хвилин, поки йдеш додому на світанку. З усього, що сталося цієї ночі, найкращим рішенням були туфлі. Покажи їх із міні.","Carrie would write a column. You send the girls a seven-minute voice note on the walk home. Of all the decisions you made last night, the shoes were the best. Show them off with a mini."],
    "tee-pamela-playboy": ["1994-й. У журнальному кіоску залишився один примірник Playboy із Памелою. Уяви, що ти встигла першою. Чорний трикотаж обрамляє обкладинку, а золоті сережки ловлять світло.","1994. One copy of Playboy with Pamela left at the newsstand. Imagine you got there first. Black jersey frames the cover. Gold hoops catch the light."],
    "tee-marilyn-vogue": ["Хтось загнув кутик старого Vogue, щоб потім показати перукарю зачіску Мерилін. Ми б зберегли всю обкладинку. На футболці вона має особливо гарний вигляд у парі з перлами й потертим денімом.","Someone folded the corner of Vogue to show their hairdresser Marilyn’s waves. We’d save the whole cover. Here it is on a tee, ready for pearls and beat-up denim."],
    "tee-britney-tour-2001": ["У 2001-му квитком у перший ряд була щітка для волосся замість мікрофона. Дзеркало пам’ятає всю хореографію. На футболці — концертна афіша Брітні з того самого року. Клич подруг на репетицію.","In 2001 a hairbrush microphone got you front row. Your mirror still remembers the choreography. Britney’s tour poster from that year is back on a tee. Time to get the girls back together."],
    "tee-weeknd-after-hours": ["За вікном таксі пливуть вогні. До дому два повороти, а до кінця After Hours ще три треки. Просиш водія проїхати набережною. Спереду — великий портрет The Weeknd, на спині — напис для тих, хто проводжає поглядом.","Lights blur past the taxi window. Two turns from home, three tracks left on After Hours. You ask for the scenic route. The Weeknd up front, lettering on the back for anyone watching you leave."],
    "tee-doja-cat": ["Спалах вихоплює з натовпу чорно-білий портрет Doja Cat. Ти повертаєшся до сцени, і в кадр потрапляє вертикальний принт на спині. Рідкісний випадок, коли хочеться викласти обидва фото.","The flash picks out a black-and-white portrait of Doja Cat in the crowd. You turn to face the stage and the vertical back print gets its own shot. Post both."],
    "tee-mickey-comic": ["На обкладинці коміксу Міккі й Плуто ще разом. Перегортаєш сторінку — і вже треба когось наздоганяти. Ми залишили собі ту першу секунду перед пригодою. Вигулюй із кедами й собакою.","Mickey and Pluto are still together on the comic cover. Turn the page and someone’s already giving chase. We kept that split second before the adventure. Take it out with your trainers and your dog."],
    "tee-bride-of-chucky": ["На весіллі Тіффані навіть букет краще ловити в рукавичках. Афіша «Нареченої Чакі» додає трохи чорного гумору до найромантичнішої речі в шафі. Діставай мереживну спідницю.","At Tiffany’s wedding, even catching the bouquet calls for gloves. The Bride of Chucky poster brings a wicked sense of humour to the sweetest thing in your wardrobe. Get the lace skirt out."],
    "tee-bambi-poster": ["На дні валізи з Італії знайшлася складена вчетверо афіша «Бембі». Так могла б початися історія цього принта. Носи його з м’яким кардиганом, наче листівку з першої подорожі, яку пам’ятаєш.","Imagine finding an Italian Bambi poster folded into quarters at the bottom of an old suitcase. A souvenir from the first trip you remember. Wear it peeking out of a soft cardigan."],
    "tee-edward-scissorhands": ["Едвард вирізає з криги янгола, а внизу Кім танцює під снігом. Саме заради цієї сцени хочеться передивлятися фільм щозими. Афішу носимо цілий рік, особливо з летючим білим шифоном.","Edward carves an angel out of ice. Below him, Kim dances in the snow. The scene we come back to every winter, on a movie poster we wear year-round with floaty white chiffon."],
    "tee-batman-returns": ["Селіна повернулася додому, дістала швейну машинку й перекроїла собі долю. Жінка-кішка з «Бетмен повертається» на вільній футболці. Лакові чоботи підхоплять блиск її костюма.","Selina came home, took out her sewing machine and stitched herself a new life. Catwoman from Batman Returns on a loose tee. Patent boots pick up the shine of her catsuit."],
    "tee-pulp-fiction-poster": ["На афіші Мія Воллес лежить із книжкою. Ми ж уже чуємо перші ноти твісту. Підкоти джинси вище щиколоток і залиш трохи місця між столиками. Раптом сьогодні конкурс.","Mia Wallace is stretched out with a book on the poster. We can already hear the twist. Roll your jeans above the ankle and leave a little space between the tables. There might be a contest."],
    "tee-scooby-zoinks": ["У фургоні Mystery Machine є вільне місце. За планом — розгадати таємницю старого будинку, але спочатку Скубі просить заїхати по снеки. Вдягай у дорогу з широкими шортами. Потрібні великі кишені.","There’s a spare seat in the Mystery Machine. A haunted house to investigate, but Scooby wants a snack stop first. Wear with baggy shorts. You’ll need the pockets."],
    "britney-bubble": ["Ти рахуєш до трьох, Брітні надуває рожеву бульбашку, і затвор клацає за мить до того, як вона лусне. Візьми цей відтінок рожевого на наступний манікюр.","You count to three. Britney blows a pink bubble. The shutter clicks a heartbeat before it pops. Save that shade of pink for your next manicure."],
    "playboy": ["Уяви найкоротші збори на вечірку. Кролик уже вдягнув метелика, тобі залишилося вибрати джинси. Ми за темний денім із низькою посадкою й маленьку сумку під пахвою.","The quickest party prep ever. The bunny’s already wearing a bow tie. All you have to do is pick the jeans. Our vote goes to dark low-rise denim and a tiny shoulder bag."],
    "bad-baby": ["Пустушка виросла разом із нами й тепер носить леопард. У скриньці з дитячими скарбами їй стало тісно, зате вона чудово вписалася у твою колекцію срібних прикрас.","The pacifier grew up with us and developed a taste for leopard print. Bad Baby looks right at home next to your very grown-up collection of silver jewellery."],
    "beavis-butthead": ["Перший оверсайз Лери жив у татовій шафі. Велика сіра футболка з Бівісом і Батхедом і те дитяче відчуття, що можна все. Ми повернули той самий принт. Цю футболку вже можна залишити собі.","Lera’s first oversized tee belonged to her dad. It was grey, it had Beavis and Butt-Head on it, and she still remembers how free she felt in it. We brought the print back. This one’s yours to keep."],
    "good-pussy": ["Бабуся схвалила б кошеня. І мереживне сердечко теж. А тоді дістала б окуляри й прочитала підпис. Одягни з перлами, щоб інтрига тривала на секунду довше.","Grandma would approve of the kitten. The lace heart, too. Then she’d put her glasses on and read the caption. Add pearls to keep her guessing a second longer."],
    "skater-girl": ["У сумці була запасна пара кедів. Там і залишилася. На принті — підбори на скейті, леопард і рожевий. До цієї трійці ми б додали хіба що білі гольфи.","She packed a spare pair of trainers. They stayed in the bag. Heels on a skateboard, leopard print and pink. The only thing we’d add is a pair of white knee socks."],
    "pillow-talk": ["Бетті Буп уже в ліжку. Ще одне «і що він відповів?» — і за вікном світає. Для ночей, коли найцікавіша частина побачення починається вдома, телефоном із подругою.","Betty Boop’s already in bed. One more “and what did he say?” and the sun’s coming up. For nights when the best part of the date is the debrief with your best friend."],
    "only-fans": ["У твого фан-клубу закрита репетиція. У першому ряду — подруга, яка знімає тебе з правильного ракурсу, і кіт. Лаконічний напис Only Fans залишає склад гостей у секреті.","A private rehearsal for your fan club. Front row, your best friend who knows all your angles, and the cat. The little Only Fans joke keeps the guest list a secret."],
    "long-soft-rebel": ["Киця з пірсингом зібралася на прогулянку. Джинси так і залишилися на стільці. У версії Long ніжно-рожевий носик і срібні прикраси опинилися на футболці, яку можна носити як мінісукню. Додай високі чоботи.","The pierced kitten’s going out. The jeans stayed on the chair. A pink nose and glints of silver on our Long tee, cut to double as a mini dress. Add tall boots."],
    "long-eminem": ["Колись ти позичала в нього футболку, бо вона була завдовжки як сукня. Тепер у тебе є власна, рожева, з Емінемом на обкладинці Teen People. Носи Long як мінісукню з кедами. Повертати нікому не доведеться.","You used to borrow his tee because it was long enough to wear as a dress. Now you’ve got your own, in pink, with Eminem on the cover of Teen People. Wear Long as a mini with trainers. No returns to his place required."],
    "long-barbwire": ["Сеанс «Барб Вайр» закінчився, а ти подумки вже приміряєш гардероб Памели. Почни з чорної футболки Long із кіноафішею. Носи як мінісукню з широким ременем на стегнах і ключами від мотоцикла в руці.","The Barb Wire credits roll and you’re already trying on Pamela’s wardrobe in your head. Start with the black Long tee as a mini dress. Sling a wide belt low on your hips. Motorcycle keys optional."],
    "bad-baby-long": ["Пустушка в леопарді вислизнула з дитячого альбому й опинилася в примірочній. Їй пасує міні. Подовжену Bad Baby можна носити як сукню з грубими черевиками й крихітною сумкою для цукерок.","A leopard-print pacifier escaped the baby album and found its way into the fitting room. Turns out it loves a mini. Wear Bad Baby Long as a dress with chunky boots and a tiny bag for sweets."]
  };
  const locale = file === 'en.html' ? 1 : 0;
  const copy = Object.fromEntries(Object.entries(stories).map(([id, pair]) => [id, pair[locale]]));
  const anchor = "  var pmDescr    = document.getElementById('pmDescr');";
  const assignment = /^    pmDescr\.innerHTML = .*;$/m;
  if (!html.includes(anchor) || !assignment.test(html)) throw new Error('Missing description in ' + file);
  const declaration = '  var teeStories = ' + JSON.stringify(copy).replace(/</g, '\\u003c') + ';';
  const updated = html.includes('  var teeStories = ')
    ? html.replace(/^  var teeStories = .*;$/m, () => declaration)
    : html.replace(anchor, () => anchor + '\n' + declaration);
  return updated.replace(assignment, line => line.includes('teeStories[p.uid]') ? line :
    line.replace('pmDescr.innerHTML = ', 'pmDescr.innerHTML = teeStories[p.uid] ? escapeHtml(teeStories[p.uid]) : '));
}
