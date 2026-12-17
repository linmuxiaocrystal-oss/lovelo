import { hashPassword } from './auth.js';
import type { Db } from './db.js';

function offsetDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function seedIfEmpty(db: Db): void {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const demoPass = hashPassword('123456');

  const insertUser = db.prepare(`
    INSERT INTO users (
      username, password_hash, nickname, avatar_url, bio, role,
      friend_code, share_slug, public_share_enabled, hide_prices_from_friends, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const demoRes = insertUser.run(
    'demo',
    demoPass,
    '草莓奶糖',
    '/demo-assets/ribbon-kc.svg',
    '甜系重度爱好者，喜欢草莓蛋糕柄图、奶油蕾丝和下午茶小聚。',
    'admin',
    'LO-1001',
    'berry-cream',
    1,
    0,
    now,
  );
  const demoId = Number(demoRes.lastInsertRowid);

  const momoRes = insertUser.run(
    'momo',
    demoPass,
    '桃桃布丁',
    '/demo-assets/macaron-jsk.svg',
    '收集一切粉粉嫩嫩的马卡龙色系裙子，欢迎亲友来种草互夸！',
    'user',
    'LO-1002',
    'momo-pudding',
    1,
    1,
    now,
  );
  const momoId = Number(momoRes.lastInsertRowid);

  db.prepare(
    `INSERT INTO invite_codes (code, created_by, max_uses, used_count, note, is_active, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
  ).run('LOVELO2026', demoId, 50, 0, '亲友首期邀请码', now);

  db.prepare(
    `INSERT INTO friendships (requester_id, addressee_id, status, created_at)
     VALUES (?, ?, 'accepted', ?)`,
  ).run(demoId, momoId, now);

  const insertItem = db.prepare(`
    INSERT INTO wardrobe_items (
      user_id, name, brand, category, status, color, size, style_tag, channel,
      deposit_price, balance_price, total_price, balance_due_date, purchase_date, expected_ship_date,
      images_json, notes, is_private, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  const demoItems = [
    {
      name: '草莓鲜奶油蛋糕 JSK',
      brand: 'Angelic Pretty',
      category: 'JSK',
      status: 'owned',
      color: '樱花粉',
      size: '均码',
      style_tag: '甜系',
      channel: '日拍二手',
      deposit_price: null,
      balance_price: null,
      total_price: 1880,
      balance_due_date: '',
      purchase_date: offsetDate(-45),
      expected_ship_date: '',
      images: ['/demo-assets/strawberry-jsk.svg'],
      notes: '背面素鸡松紧很友好，草莓柄图实物超级软萌，最喜欢配奶白姬袖内搭。',
      is_private: 0,
    },
    {
      name: '香草蕾丝娃娃领 OP',
      brand: 'Baby, the Stars Shine Bright',
      category: 'OP',
      status: 'preorder',
      color: '奶白',
      size: 'M',
      style_tag: '甜系',
      channel: '官方预约',
      deposit_price: 450,
      balance_price: 1180,
      total_price: 1630,
      balance_due_date: offsetDate(5),
      purchase_date: offsetDate(-60),
      expected_ship_date: offsetDate(20),
      images: ['/demo-assets/vanilla-op.svg'],
      notes: '再过几天就要补尾款啦，准备留着下个月生日茶会穿。',
      is_private: 0,
    },
    {
      name: '莓果格纹荷叶边 SK',
      brand: '仲夏物语',
      category: 'SK',
      status: 'preorder',
      color: '玫红莓果',
      size: 'S',
      style_tag: '古典',
      channel: '淘宝定金',
      deposit_price: 120,
      balance_price: 368,
      total_price: 488,
      balance_due_date: offsetDate(11),
      purchase_date: offsetDate(-32),
      expected_ship_date: offsetDate(28),
      images: ['/demo-assets/berry-sk.svg'],
      notes: '高腰格纹日常搭针织开衫也很好看，记得留意尾款短信。',
      is_private: 0,
    },
    {
      name: '象牙白蕾丝姬袖衬衫',
      brand: 'Classical Puppets',
      category: 'BLOUSE',
      status: 'owned',
      color: '奶白',
      size: 'M',
      style_tag: '优雅百搭',
      channel: '淘宝现货',
      deposit_price: null,
      balance_price: null,
      total_price: 298,
      balance_due_date: '',
      purchase_date: offsetDate(-80),
      expected_ship_date: '',
      images: ['/demo-assets/princess-blouse.jpg'],
      notes: '雪纺面料很透气，可拆卸蝴蝶结领结非常实用。',
      is_private: 0,
    },
    {
      name: '樱粉缎带珍珠发箍 KC',
      brand: '甜心糖果屋',
      category: 'KC',
      status: 'owned',
      color: '樱花粉',
      size: '均码',
      style_tag: '甜系',
      channel: '闲鱼好价',
      deposit_price: null,
      balance_price: null,
      total_price: 138,
      balance_due_date: '',
      purchase_date: offsetDate(-40),
      expected_ship_date: '',
      images: ['/demo-assets/ribbon-kc.svg'],
      notes: '和草莓蛋糕 JSK 色差几乎为零，拍照很出片。',
      is_private: 0,
    },
    {
      name: '云朵网纱日常蓬蓬裙撑',
      brand: 'Aurora & Ariel',
      category: 'PETTICOAT',
      status: 'owned',
      color: '奶白',
      size: '45cm',
      style_tag: '基础打底',
      channel: '淘宝现货',
      deposit_price: null,
      balance_price: null,
      total_price: 168,
      balance_due_date: '',
      purchase_date: offsetDate(-95),
      expected_ship_date: '',
      images: ['/demo-assets/cloud-petticoat.svg'],
      notes: '钟型撑力足够日常穿，内衬纯棉不扎腿。',
      is_private: 0,
    },
    {
      name: '粉釉蝴蝶结玛丽珍鞋',
      brand: '棉花糖鞋坊',
      category: 'SHOES',
      status: 'wishlist',
      color: '樱花粉',
      size: '37',
      style_tag: '甜系',
      channel: '官方通贩',
      deposit_price: null,
      balance_price: null,
      total_price: 329,
      balance_due_date: '',
      purchase_date: '',
      expected_ship_date: '',
      images: ['/demo-assets/mary-jane.jpg'],
      notes: '圆头厚底显脚小，等下次凑满减活动再带回家。',
      is_private: 0,
    },
    {
      name: '奶油爱心茶会小手提包',
      brand: 'Angelic Pretty',
      category: 'ACCESSORY',
      status: 'sold',
      color: '奶白',
      size: '均码',
      style_tag: '甜系',
      channel: '闲鱼出物',
      deposit_price: null,
      balance_price: null,
      total_price: 420,
      balance_due_date: '',
      purchase_date: offsetDate(-140),
      expected_ship_date: '',
      images: ['/demo-assets/teaparty-bag.jpg'],
      notes: '放不下大手机所以出给同城姐妹啦，回血继续蹲新裙子。',
      is_private: 0,
    },
    {
      name: '私密备忘：定制手作蕾丝边罩裙',
      brand: '个人手作定制',
      category: 'ACCESSORY',
      status: 'wishlist',
      color: '奶白',
      size: '定制',
      style_tag: '古典',
      channel: '私人约稿',
      deposit_price: null,
      balance_price: null,
      total_price: 520,
      balance_due_date: '',
      purchase_date: '',
      expected_ship_date: '',
      images: ['/demo-assets/cloud-petticoat.svg'],
      notes: '这条设为仅自己可见，作为小秘密备忘。',
      is_private: 1,
    },
  ];

  const demoItemIds: number[] = [];
  for (const item of demoItems) {
    const res = insertItem.run(
      demoId,
      item.name,
      item.brand,
      item.category,
      item.status,
      item.color,
      item.size,
      item.style_tag,
      item.channel,
      item.deposit_price,
      item.balance_price,
      item.total_price,
      item.balance_due_date,
      item.purchase_date,
      item.expected_ship_date,
      JSON.stringify(item.images),
      item.notes,
      item.is_private,
      now,
      now,
    );
    demoItemIds.push(Number(res.lastInsertRowid));
  }

  const momoItems = [
    {
      name: '薄荷粉马卡龙甜点 JSK',
      brand: 'Angelic Pretty',
      category: 'JSK',
      status: 'owned',
      color: '薄荷绿',
      size: '均码',
      style_tag: '甜系',
      channel: '日拍二手',
      deposit_price: null,
      balance_price: null,
      total_price: 1650,
      balance_due_date: '',
      purchase_date: offsetDate(-25),
      expected_ship_date: '',
      images: ['/demo-assets/macaron-jsk.svg'],
      notes: '薄荷绿拼樱花粉的配色太甜啦，洗过一次依然很挺括。',
      is_private: 0,
    },
    {
      name: '干枯玫瑰丝绒斗篷套装',
      brand: 'Metamorphose',
      category: 'SET',
      status: 'preorder',
      color: '酒红',
      size: 'M',
      style_tag: '古典',
      channel: '官网预约',
      deposit_price: 500,
      balance_price: 1450,
      total_price: 1950,
      balance_due_date: offsetDate(18),
      purchase_date: offsetDate(-20),
      expected_ship_date: offsetDate(40),
      images: ['/demo-assets/rose-set.svg'],
      notes: '秋冬小斗篷太贵气了，已经提前准备好配套珍珠耳夹。',
      is_private: 0,
    },
    {
      name: '粉釉蝴蝶结玛丽珍鞋',
      brand: '棉花糖鞋坊',
      category: 'SHOES',
      status: 'owned',
      color: '樱花粉',
      size: '36',
      style_tag: '甜系',
      channel: '淘宝现货',
      deposit_price: null,
      balance_price: null,
      total_price: 318,
      balance_due_date: '',
      purchase_date: offsetDate(-55),
      expected_ship_date: '',
      images: ['/demo-assets/mary-jane.jpg'],
      notes: '暴走一下午都不磨脚，强烈推荐给姐妹们！',
      is_private: 0,
    },
    {
      name: '桃桃的隐藏小金库心愿单',
      brand: '保密手作店',
      category: 'OP',
      status: 'wishlist',
      color: '香芋紫',
      size: 'M',
      style_tag: '华丽',
      channel: '私人订制',
      deposit_price: null,
      balance_price: null,
      total_price: 2680,
      balance_due_date: '',
      purchase_date: '',
      expected_ship_date: '',
      images: ['/demo-assets/vanilla-op.svg'],
      notes: '仅自己可见，准备偷偷攒钱拿下。',
      is_private: 1,
    },
  ];

  const momoItemIds: number[] = [];
  for (const item of momoItems) {
    const res = insertItem.run(
      momoId,
      item.name,
      item.brand,
      item.category,
      item.status,
      item.color,
      item.size,
      item.style_tag,
      item.channel,
      item.deposit_price,
      item.balance_price,
      item.total_price,
      item.balance_due_date,
      item.purchase_date,
      item.expected_ship_date,
      JSON.stringify(item.images),
      item.notes,
      item.is_private,
      now,
      now,
    );
    momoItemIds.push(Number(res.lastInsertRowid));
  }

  // Coords for demo user
  const insertCoord = db.prepare(`
    INSERT INTO coords (user_id, title, worn_date, occasion, notes, photos_json, is_private, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?)
  `);
  const insertCoordItem = db.prepare('INSERT INTO coord_items (coord_id, item_id) VALUES (?, ?)');

  const coord1 = Number(
    insertCoord.run(
      demoId,
      '草莓午茶双人约拍',
      offsetDate(-14),
      '下午茶聚会',
      '草莓蛋糕 JSK 搭配象牙白姬袖衬衫，再戴上同色系珍珠 KC，阳光下奶油感满分！',
      JSON.stringify(['/demo-assets/coord-teaparty.svg']),
      now,
    ).lastInsertRowid,
  );
  // Link strawberry-jsk (0), princess-blouse (3), ribbon-kc (4), cloud-petticoat (5)
  for (const idx of [0, 3, 4, 5]) {
    insertCoordItem.run(coord1, demoItemIds[idx]);
  }

  const coord2 = Number(
    insertCoord.run(
      demoId,
      '甜品店周末日常轻 lo',
      offsetDate(-4),
      '周末逛街',
      '换上更轻便的云朵裙撑，走路逛街一下午都很轻松。',
      JSON.stringify(['/demo-assets/strawberry-jsk.svg']),
      now,
    ).lastInsertRowid,
  );
  for (const idx of [0, 3, 5]) {
    insertCoordItem.run(coord2, demoItemIds[idx]);
  }

  // Likes & warm comments between demo and momo
  const insertLike = db.prepare('INSERT INTO item_likes (item_id, user_id, created_at) VALUES (?, ?, ?)');
  insertLike.run(demoItemIds[0], momoId, now);
  insertLike.run(demoItemIds[1], momoId, now);
  insertLike.run(momoItemIds[0], demoId, now);

  const insertComment = db.prepare(
    'INSERT INTO item_comments (item_id, user_id, content, created_at) VALUES (?, ?, ?, ?)',
  );
  insertComment.run(demoItemIds[0], momoId, '这条草莓蛋糕实拍太甜了！下次茶会我们一起穿粉色系双子！', now);
  insertComment.run(demoItemIds[1], momoId, '香草 OP 的花边领好精致，坐等你补完尾款发返图呀～', now);
  insertComment.run(momoItemIds[0], demoId, '薄荷粉配色好清新，已经被你狠狠种草了！', now);

  seedCatalogIfEmpty(db);
}

export function seedCatalogIfEmpty(db: Db): void {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM catalog_items').get() as { cnt: number };
  if (row.cnt > 0) return;

  const now = new Date().toISOString();
  const adminRow = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1").get() as
    | { id: number }
    | undefined;
  const createdBy = adminRow?.id ?? null;

  const starterCatalog = [
    {
      name: '草莓鲜奶油蛋糕 JSK',
      brand: 'Angelic Pretty',
      category: 'JSK',
      color: '樱花粉',
      style_tag: '甜系',
      release_year: '2024',
      reference_price: 1880,
      images: ['/demo-assets/strawberry-jsk.svg'],
      notes: '经典甜系草莓蛋糕印花，背面素鸡松紧穿着舒适。',
      usage_count: 12,
    },
    {
      name: '香草蕾丝娃娃领 OP',
      brand: 'Baby, the Stars Shine Bright',
      category: 'OP',
      color: '奶白',
      style_tag: '甜系',
      release_year: '2025',
      reference_price: 1630,
      images: ['/demo-assets/vanilla-op.svg'],
      notes: '泡泡袖配蕾丝彼得潘领，茶会仪式感满分。',
      usage_count: 9,
    },
    {
      name: '薄荷粉马卡龙甜点 JSK',
      brand: 'Angelic Pretty',
      category: 'JSK',
      color: '薄荷绿',
      style_tag: '甜系',
      release_year: '2024',
      reference_price: 1650,
      images: ['/demo-assets/macaron-jsk.svg'],
      notes: '马卡龙甜品店印花搭配奶油荷叶边。',
      usage_count: 8,
    },
    {
      name: '干枯玫瑰丝绒斗篷套装',
      brand: 'Metamorphose',
      category: 'SET',
      color: '酒红',
      style_tag: '古典',
      release_year: '2025',
      reference_price: 1950,
      images: ['/demo-assets/rose-set.svg'],
      notes: '秋冬厚实丝绒斗篷配半裙套装，自带贵气古典感。',
      usage_count: 7,
    },
    {
      name: '莓果格纹荷叶边 SK',
      brand: '仲夏物语',
      category: 'SK',
      color: '玫红莓果',
      style_tag: '古典',
      release_year: '2025',
      reference_price: 488,
      images: ['/demo-assets/berry-sk.svg'],
      notes: '高腰格纹配象牙白蕾丝裙摆，日常轻 lo 也很好搭。',
      usage_count: 10,
    },
    {
      name: '象牙白蕾丝姬袖衬衫',
      brand: 'Classical Puppets',
      category: 'BLOUSE',
      color: '奶白',
      style_tag: '优雅百搭',
      release_year: '2024',
      reference_price: 298,
      images: ['/demo-assets/princess-blouse.jpg'],
      notes: '透气雪纺姬袖内搭，可拆卸领结适配各类 JSK。',
      usage_count: 15,
    },
    {
      name: '樱粉缎带珍珠发箍 KC',
      brand: '甜心糖果屋',
      category: 'KC',
      color: '樱花粉',
      style_tag: '甜系',
      release_year: '2024',
      reference_price: 138,
      images: ['/demo-assets/ribbon-kc.svg'],
      notes: '双层缎带蝴蝶结配水滴珍珠，百搭甜系主裙。',
      usage_count: 11,
    },
    {
      name: '云朵网纱日常蓬蓬裙撑',
      brand: 'Aurora & Ariel',
      category: 'PETTICOAT',
      color: '奶白',
      style_tag: '基础打底',
      release_year: '2024',
      reference_price: 168,
      images: ['/demo-assets/cloud-petticoat.svg'],
      notes: '45cm 钟型日常裙撑，纯棉内衬不扎腿。',
      usage_count: 14,
    },
    {
      name: '粉釉蝴蝶结玛丽珍鞋',
      brand: '棉花糖鞋坊',
      category: 'SHOES',
      color: '樱花粉',
      style_tag: '甜系',
      release_year: '2025',
      reference_price: 329,
      images: ['/demo-assets/mary-jane.jpg'],
      notes: '圆头厚底玛丽珍鞋，脚踝蝴蝶结绑带显脚小。',
      usage_count: 6,
    },
    {
      name: '奶油爱心茶会小手提包',
      brand: 'Angelic Pretty',
      category: 'ACCESSORY',
      color: '奶白',
      style_tag: '甜系',
      release_year: '2024',
      reference_price: 420,
      images: ['/demo-assets/teaparty-bag.jpg'],
      notes: '立体爱心包身配樱粉大蝴蝶结，茶会拍照超吸睛。',
      usage_count: 9,
    },
  ];

  const stmt = db.prepare(`
    INSERT INTO catalog_items (
      name, brand, category, color, style_tag, release_year, reference_price,
      images_json, notes, created_by, usage_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of starterCatalog) {
    stmt.run(
      item.name,
      item.brand,
      item.category,
      item.color,
      item.style_tag,
      item.release_year,
      item.reference_price,
      JSON.stringify(item.images),
      item.notes,
      createdBy,
      item.usage_count,
      now,
      now,
    );
  }
}
