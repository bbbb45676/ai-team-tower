// 布置目錄裡「新家具」的解鎖價（金幣）。伺服器（lib/theme.mjs）與網頁共用，只有資料。
// 原本那 17 種家具的價錢在 lib/theme.mjs 的 PRICES；這裡是後來加的：休閒設備、房間擺設、戶外的東西。
// 目錄裡每加一種新家具，這裡都要有它的 id，伺服器才認得、才存得起來。
export const ITEM_UNLOCK = {
  // 休閒設備
  tv: 520, pingpong: 640, scoreboard: 240, treadmill: 560, dumbbells: 320, yogamat: 120, punchbag: 360,
  // 戶外
  'out-pool': 600, 'out-diving': 180, 'out-slide': 500, 'out-shower': 120, 'out-lounger': 90, 'out-parasol': 110, 'out-side-table': 60, 'out-side-table-book': 60,
  'out-flipflops': 30, 'out-beach-ball': 40, 'out-cooler': 60, 'out-clothesline': 80, 'out-lifeguard': 220, 'out-palm': 200, 'out-palm-tall': 240, 'out-palm-lean': 200,
  'out-pot': 70, 'out-pot-s': 50, 'out-deck-mat': 40, 'out-kiosk': 600, 'out-menu-board': 50, 'out-signpost': 80, 'out-bench': 120, 'out-fountain': 550, 'out-lamp': 100,
  'out-lamp-bird': 110, 'out-tree-fruit': 260, 'out-tree': 280, 'out-cherry': 240, 'out-cherry-s': 200, 'out-pine': 180, 'out-pine-s': 140, 'out-pond': 450, 'out-fishing': 130,
  'out-picnic': 150, 'out-yoga-mat': 40, 'out-bike': 200, 'out-stump': 70, 'out-mushroom': 30, 'out-rocks': 40, 'out-rock': 30, 'out-bush': 50, 'out-bush-flower': 60,
  'out-flowers': 40, 'out-flowers-wild': 40, 'out-flowers-s': 30, 'out-flowers-fly': 50, 'out-daisy': 30, 'out-grass': 30, 'out-grass-s': 30,
  // 房間擺設：牆上的
  'window-sky': 160, 'window-dusk': 180, 'window-night': 200, 'window-big': 220, 'window-cafe': 240, 'ac-unit': 150, clock: 60, 'clock-small': 40, sconce: 80, extinguisher: 40,
  kanban: 140, 'kanban-s': 110, corkboard: 150, moodboard: 150, 'moodboard-s': 100, pegboard: 160, 'device-wall': 260, 'screen-term': 280, 'screen-dash': 260, 'screen-slides': 300,
  'hex-wall': 200, 'hex-wall-s': 150, 'hex-strip': 160, 'acoustic-panels': 120, 'status-light': 70,
  'shelf-books': 110, 'shelf-box': 110, 'shelf-photo': 110, 'shelf-read': 100, 'shelf-globe': 100, 'shelf-ivy': 100, 'shelf-speaker': 90, 'shelf-mini': 70, 'shelf-vine': 70,
  'shelf-trophy': 120, 'shelf-awards': 180, 'shelf-games': 140, 'shelf-figures': 150, 'shelf-sport': 130, 'shelf-towels': 90, 'shelf-cups': 90,
  'poster-esports': 60, 'poster-gg': 50, 'poster-play': 50, 'poster-pixel': 40, 'poster-rocket': 40, 'poster-bug': 50, 'poster-bug-s': 30, 'poster-atom': 40, 'poster-table': 50,
  'poster-map': 40, 'poster-map-w': 60, 'poster-aa': 50, 'poster-aa-s': 40, 'poster-wheel': 40, 'poster-code': 50, 'poster-peak': 70, 'poster-peak-s': 30, 'poster-wave': 50,
  'poster-jersey': 80, 'poster-fit': 50, 'poster-cert': 30, 'logo-plaque': 200, 'name-plaque': 120, 'head-plaque': 60, 'neon-pad': 180, 'medal-rack': 120, hoop: 220, mirror: 240,
  'banner-fit': 90, 'wall-bars': 200, 'menu-board': 100,
  // 房間擺設：地上的
  bookcase: 260, pouf: 70, 'floor-lamp': 110, 'draft-table': 280, 'bar-stool': 60, 'roll-bin': 50, credenza: 300, rack: 320, crates: 60, 'coffee-bar': 400, 'rug-s': 60, 'rug-m': 100, 'rug-l': 150,
};
