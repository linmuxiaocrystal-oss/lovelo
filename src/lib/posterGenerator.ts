import type { StatsSummary, WardrobeItem } from './api';
import { assetUrl } from './config';
import { CATEGORY_SHORT_MAP, COLOR_HEX_MAP, STATUS_LABEL_MAP } from './constants';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = assetUrl(src);
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = '#FFF7F5';
  ctx.fillRect(x, y, w, h);

  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let drawW = w;
  let drawH = h;
  let dx = x;
  let dy = y;
  if (imgRatio > boxRatio) {
    drawW = h * imgRatio;
    dx = x - (drawW - w) / 2;
  } else {
    drawH = w / imgRatio;
    dy = y - (drawH - h) / 2;
  }
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function drawScallopedLaceFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  roundRectPath(ctx, x, y, w, h, 36);
  ctx.fill();
  ctx.strokeStyle = '#F2D7DF';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Delicate top & bottom lace scallops
  ctx.fillStyle = '#FFEAF0';
  const count = 18;
  const step = (w - 80) / count;
  for (let i = 0; i < count; i += 1) {
    const cx = x + 40 + step * (i + 0.5);
    ctx.beginPath();
    ctx.arc(cx, y + 6, step * 0.42, 0, Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, y + h - 6, step * 0.42, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBowWatermark(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#D96B8A';
  ctx.beginPath();
  ctx.ellipse(-15, 0, 14, 9, -0.25, 0, Math.PI * 2);
  ctx.ellipse(15, 0, 14, 9, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#C15272';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2,
): number {
  const chars = Array.from(text);
  let line = '';
  let drawnLines = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const test = line + chars[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      drawnLines += 1;
      if (drawnLines >= maxLines) {
        ctx.fillText(line.slice(0, -1) + '…', x, y + (drawnLines - 1) * lineHeight);
        return y + drawnLines * lineHeight;
      }
      ctx.fillText(line, x, y + (drawnLines - 1) * lineHeight);
      line = chars[i];
    } else {
      line = test;
    }
  }
  if (line) {
    drawnLines += 1;
    ctx.fillText(line, x, y + (drawnLines - 1) * lineHeight);
  }
  return y + drawnLines * lineHeight;
}

export async function generateItemPoster(
  item: WardrobeItem,
  ownerNickname: string,
  options: { showPrice: boolean },
): Promise<string> {
  const width = 900;
  const height = 1240;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#FFF6F8');
  bgGrad.addColorStop(1, '#FFF9F5');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  drawScallopedLaceFrame(ctx, 48, 48, width - 96, height - 96);

  // Header
  ctx.fillStyle = '#D96B8A';
  ctx.font = '700 32px "Cormorant Garamond", "Noto Serif SC", serif';
  ctx.fillText('LOVELO', 96, 118);

  ctx.fillStyle = '#7A5460';
  ctx.font = '500 22px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${ownerNickname} 的衣橱图鉴`, width - 96, 116);
  ctx.textAlign = 'left';

  // Cover Photo
  const cover = await loadImage(item.images[0] || '');
  if (cover) {
    drawCoverImage(ctx, cover, 96, 148, width - 192, 620, 48);
  } else {
    ctx.fillStyle = '#FFF2F5';
    roundRectPath(ctx, 96, 148, width - 192, 620, 48);
    ctx.fill();
  }

  // Title & Brand
  ctx.fillStyle = '#3D242C';
  ctx.font = '700 40px "Noto Serif SC", serif';
  const nextY = wrapText(ctx, item.name, 96, 836, width - 192, 52, 2);

  ctx.fillStyle = '#7A5460';
  ctx.font = '600 26px "Noto Sans SC", sans-serif';
  const metaParts = [
    item.brand || '独立收藏',
    CATEGORY_SHORT_MAP[item.category] || item.category,
    STATUS_LABEL_MAP[item.status] || item.status,
  ];
  ctx.fillText(metaParts.join(' · '), 96, nextY + 18);

  // Color swatch & info grid
  const infoY = nextY + 62;
  ctx.strokeStyle = '#F2D7DF';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, infoY);
  ctx.lineTo(width - 96, infoY);
  ctx.stroke();

  const colorHex = COLOR_HEX_MAP[item.color] || '#F6B5C8';
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.arc(114, infoY + 52, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#E4C0A2';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#3D242C';
  ctx.font = '500 24px "Noto Sans SC", sans-serif';
  const detailLine = [
    item.color || '奶油色系',
    item.style_tag || '甜美手账',
    `上身 ${item.wear_count} 次`,
  ].join('   |   ');
  ctx.fillText(detailLine, 144, infoY + 60);

  if (options.showPrice && !item.price_hidden && item.total_price !== null) {
    ctx.fillStyle = '#D96B8A';
    ctx.font = '700 32px "Quicksand", "Noto Sans SC", sans-serif';
    ctx.fillText(`入手记录 ¥${item.total_price.toFixed(0)}`, 96, infoY + 120);
  } else if (item.notes) {
    ctx.fillStyle = '#7A5460';
    ctx.font = '400 24px "Noto Sans SC", sans-serif';
    wrapText(ctx, `“${item.notes}”`, 96, infoY + 114, width - 192, 34, 2);
  }

  // Footer watermark
  drawBowWatermark(ctx, width / 2, height - 102);
  ctx.fillStyle = '#9D7581';
  ctx.font = '500 20px "Quicksand", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Recorded with LOVELO · 甜蜜与蕾丝的日常收藏', width / 2, height - 66);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export type PosterScope = 'owned_preorder' | 'owned' | 'all';

export async function generateWardrobePoster(
  ownerNickname: string,
  items: WardrobeItem[],
  stats: StatsSummary | null,
  options: { scope?: PosterScope } = {},
): Promise<string> {
  const scope = options.scope ?? 'owned_preorder';
  const width = 960;
  const height = 1320;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#FFF4F7');
  bgGrad.addColorStop(1, '#FFF9F5');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  drawScallopedLaceFrame(ctx, 44, 44, width - 88, height - 88);

  // Header
  ctx.fillStyle = '#D96B8A';
  ctx.font = '700 42px "Cormorant Garamond", "Noto Serif SC", serif';
  ctx.fillText(`${ownerNickname} 的 LOVELO 衣橱`, 92, 130);

  const scopedItems =
    scope === 'owned'
      ? items.filter((i) => i.status === 'owned')
      : scope === 'all'
        ? items
        : items.filter((i) => i.status === 'owned' || i.status === 'preorder');

  const scopeLabel =
    scope === 'owned'
      ? `已拥有在柜 ${scopedItems.length} 件`
      : scope === 'all'
        ? `收录全部 ${scopedItems.length} 件`
        : `在柜与预约 ${scopedItems.length} 件`;

  const topBrand = stats?.byBrand[0]?.brand || 'Lolita 收藏';
  ctx.fillStyle = '#7A5460';
  ctx.font = '500 24px "Noto Sans SC", sans-serif';
  ctx.fillText(
    `总收录 ${items.length} 件 · ${scopeLabel} · 最爱品牌 ${topBrand}`,
    92,
    176,
  );

  // Color palette dots
  const colors = Array.from(new Set(scopedItems.map((i) => i.color).filter(Boolean))).slice(0, 7);
  colors.forEach((cName, idx) => {
    const cx = 108 + idx * 42;
    ctx.fillStyle = COLOR_HEX_MAP[cName] || '#F6B5C8';
    ctx.beginPath();
    ctx.arc(cx, 224, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E4C0A2';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // 2x3 Showcase grid
  const featured = scopedItems.slice(0, 6);
  const loadedImgs = await Promise.all(featured.map((it) => loadImage(it.images[0] || '')));

  const cols = 2;
  const gap = 28;
  const cardW = (width - 184 - gap) / cols;
  const cardH = 290;
  const startY = 272;

  featured.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = 92 + col * (cardW + gap);
    const y = startY + row * (cardH + 22);

    ctx.fillStyle = '#FFF8FA';
    roundRectPath(ctx, x, y, cardW, cardH, 22);
    ctx.fill();
    ctx.strokeStyle = '#F2D7DF';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const img = loadedImgs[idx];
    if (img) {
      drawCoverImage(ctx, img, x + 14, y + 14, cardW - 28, 200, 16);
    }
    ctx.fillStyle = '#3D242C';
    ctx.font = '600 22px "Noto Sans SC", sans-serif';
    wrapText(ctx, item.name, x + 16, y + 246, cardW - 32, 26, 1);
    ctx.fillStyle = '#7A5460';
    ctx.font = '500 18px "Noto Sans SC", sans-serif';
    ctx.fillText(item.brand || CATEGORY_SHORT_MAP[item.category] || '', x + 16, y + 274);
  });

  drawBowWatermark(ctx, width / 2, height - 102);
  ctx.fillStyle = '#9D7581';
  ctx.font = '500 21px "Quicksand", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LOVELO · 奶油蕾丝 Lolita 衣橱图鉴', width / 2, height - 66);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}
