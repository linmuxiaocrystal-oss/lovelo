export interface CategoryOption {
  value: string;
  label: string;
  short: string;
}

export const CATEGORIES: CategoryOption[] = [
  { value: 'JSK', label: 'JSK · 背带裙', short: 'JSK' },
  { value: 'OP', label: 'OP · 连衣裙', short: 'OP' },
  { value: 'SK', label: 'SK · 半身裙', short: 'SK' },
  { value: 'SET', label: '套装 · Set', short: '套装' },
  { value: 'BLOUSE', label: '衬衫 / 内搭', short: '衬衫' },
  { value: 'KC', label: 'KC / 头饰发带', short: '头饰' },
  { value: 'PETTICOAT', label: '裙撑 / 衬裙', short: '裙撑' },
  { value: 'SHOES', label: '鞋袜', short: '鞋袜' },
  { value: 'ACCESSORY', label: '包包 / 小物', short: '小物' },
];

export const CATEGORY_LABEL_MAP: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.value, c.label]),
);

export const CATEGORY_SHORT_MAP: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.value, c.short]),
);

export const STATUS_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'owned', label: '已拥有' },
  { value: 'preorder', label: '预约待尾款' },
  { value: 'wishlist', label: '心愿单' },
  { value: 'sold', label: '已出闲置' },
] as const;

export const STATUS_LABEL_MAP: Record<string, string> = {
  owned: '已拥有',
  preorder: '预约待尾款',
  wishlist: '心愿单',
  sold: '已出闲置',
};

export const STATUS_COLOR_MAP: Record<string, string> = {
  owned: '#D96B8A',
  preorder: '#C98A3E',
  wishlist: '#9A6FD1',
  sold: '#8B7E82',
};

export const COLOR_SWATCHES = [
  { name: '樱花粉', hex: '#F6B5C8' },
  { name: '奶白', hex: '#FFF5E8' },
  { name: '玫红莓果', hex: '#D96B8A' },
  { name: '酒红', hex: '#9E4054' },
  { name: '薄荷绿', hex: '#BFE6D9' },
  { name: '晴空蓝', hex: '#BDDDF6' },
  { name: '香芋紫', hex: '#D7C2F0' },
  { name: '鹅黄', hex: '#F9E4A6' },
  { name: '奶茶棕', hex: '#C79F82' },
  { name: '纯黑', hex: '#3D3236' },
  { name: '生成色', hex: '#EFE5D5' },
  { name: '其他', hex: '#D8CBD0' },
] as const;

export const COLOR_HEX_MAP: Record<string, string> = Object.fromEntries(
  COLOR_SWATCHES.map((c) => [c.name, c.hex]),
);

export const STYLE_TAGS = ['甜系', '古典', '优雅百搭', '哥特', '中华风', '轻 lo / 日常', '量产系', '地雷系', '华丽', '基础打底'];

export const PURCHASE_CHANNELS = ['官方预约', '官方通贩', '淘宝现货', '淘宝定金', '日拍二手', '闲鱼好价', '私人定制', '朋友赠送'];

export const SORT_OPTIONS = [
  { value: 'newest', label: '最新录入' },
  { value: 'due_soon', label: '尾款临近优先' },
  { value: 'wear_desc', label: '上身次数最多' },
  { value: 'price_desc', label: '价格从高到低' },
  { value: 'price_asc', label: '价格从低到高' },
];

export const LOLITA_BRANDS = [
  'Angelic Pretty',
  'Baby, the Stars Shine Bright',
  'Alice and the Pirates',
  'Metamorphose',
  'Innocent World',
  'Victorian Maiden',
  'Mary Magdalene',
  'Emily Temple Cute',
  'Jane Marple',
  'Moi-même-Moitié',
  'Atelier Pierrot',
  'Atelier Boz',
  'Juliette et Justine',
  'Triple Fortune',
  'Physical Drop',
  'Royal Princess Alice',
  'PUTUMAYO',
  'axes femme kawaii',
  'Amavel',
  'Liz Lisa',
  'Ank Rouge',
  'Secret Honey',
  'ROJITA',
  'MA*RS',
  'evelyn',
  'Honey Cinnamon',
  'DearMyLove',
  '梦展望',
  'Noemie',
  'Swankiss',
  'pium',
  'michellMacaron',
  'GALFY',
  'KRY clothing',
  'DimMoire',
  'Amilige',
  'REFLEM',
  'TRAVAS TOKYO',
  '仲夏物语',
  'Classical Puppets',
  '南鹿鸣',
  '宝石匣',
  '甜心糖果屋',
  '白日梦想家',
  '告白气球家',
  '树莓森林',
  'To Alice',
  '榛果可可酱',
  '小熊星座',
  '七日甜心',
  'NyaNya',
  '梗豆物语',
  'Aurora & Ariel',
  '棉花糖鞋坊',
  '猫薄荷原创',
  '长耳朵与尖耳朵',
  '空想少女',
  '草莓witch',
  '织梦少女',
  '花朝记',
  '豹豹糖',
  '甜美马戏团',
  '玻璃纸之夜',
  '鹿鸣小筑',
  '月桂树与白鸽',
  '黑糖玛奇朵',
  '奶糖派',
  '兔熊日记',
  '星星糖果罐',
  '云端茶话会',
];

export const SUPPORTED_IMPORT_STORES = [
  { label: 'Lolibrary', href: 'https://lolibrary.org/' },
  { label: 'Liz Lisa', href: 'https://www.tokyokawaiilife.jp/fs/lizlisaadmin/c/all-dresses' },
  { label: '梦展望', href: 'https://dreamvs.jp/collections/dearmylove' },
  { label: 'ROJITA', href: 'https://rlab-store.jp/c/ROJITA' },
  { label: 'MA*RS', href: 'https://lilimpark.jp/' },
  { label: 'GALFY', href: 'https://www.acrotokyo.com/c/select/galfy' },
  { label: 'KRY', href: 'https://www.kry.tokyo/' },
  { label: 'DimMoire', href: 'https://www.acrotokyo.com/c/dimmoire' },
  { label: 'Amilige', href: 'https://a-am-studio.jp/collections/amilige' },
  { label: 'REFLEM', href: 'https://www.acrotokyo.com/c/reflem' },
] as const;
