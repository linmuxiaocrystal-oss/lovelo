import { m } from 'motion/react';
import {
  CheckCircle2,
  ChevronRight,
  Edit3,
  Eye,
  Lock,
  Trash2,
  Unlock,
  ZoomIn,
} from 'lucide-react';
import type { WardrobeItem } from '../lib/api';
import { assetUrl } from '../lib/config';
import { STATUS_COLOR_MAP, STATUS_LABEL_MAP } from '../lib/constants';
import { IOS_SPRING_PILL } from '../lib/motion';
import { MotionSheetModal } from './MotionOverlay';

interface ItemQuickActionSheetProps {
  item: WardrobeItem;
  busy?: boolean;
  onClose: () => void;
  onCompleteBalance: (item: WardrobeItem) => void;
  onChangeStatus: (item: WardrobeItem, status: WardrobeItem['status']) => void;
  onTogglePrivate: (item: WardrobeItem) => void;
  onEdit: (item: WardrobeItem) => void;
  onPreviewImages: (item: WardrobeItem) => void;
  onViewDetail: (item: WardrobeItem) => void;
  onDelete: (item: WardrobeItem) => void;
}

const QUICK_STATUSES: Array<{ value: WardrobeItem['status']; short: string }> = [
  { value: 'owned', short: '已拥有' },
  { value: 'preorder', short: '预约中' },
  { value: 'wishlist', short: '心愿单' },
  { value: 'sold', short: '已出' },
];

export function ItemQuickActionSheet({
  item,
  busy = false,
  onClose,
  onCompleteBalance,
  onChangeStatus,
  onTogglePrivate,
  onEdit,
  onPreviewImages,
  onViewDetail,
  onDelete,
}: ItemQuickActionSheetProps) {
  const cover = item.images[0] || '/demo-assets/strawberry-jsk.svg';
  const statusLabel = STATUS_LABEL_MAP[item.status] || item.status;
  const priceText =
    item.status === 'preorder' && item.balance_price !== null
      ? `待补 ¥${item.balance_price}`
      : item.total_price !== null
        ? `¥${item.total_price}`
        : '';

  return (
    <MotionSheetModal
      onClose={onClose}
      zIndexClass="z-50"
      backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
      panelClassName="w-full sm:max-w-sm bg-white border-t-2 sm:border-2 border-[var(--gold)]/85 rounded-t-[28px] sm:rounded-3xl p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
      ariaLabel={`${item.name} 快捷操作`}
      disableDragDismiss={busy}
    >
      {(dragControls) => (
        <>
          {/* Drag Handle + Header Preview */}
          <div
            onPointerDown={(e) => {
              if (!busy) dragControls.start(e);
            }}
            className="touch-none sm:touch-auto"
          >
            <div className="w-9 h-1 rounded-full bg-[var(--border-lace)] mx-auto mb-3 sm:hidden" />

            <div className="flex items-center gap-3 pb-3 border-b border-dashed border-[var(--border-lace)]">
              <div className="w-13 h-13 rounded-2xl overflow-hidden border border-[var(--border-lace)] bg-[var(--surface-soft)] shrink-0">
                <img src={assetUrl(cover)} alt={item.name} className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-[15px] text-[var(--ink)] truncate">{item.name}</h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5 flex items-center gap-1.5 truncate">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: STATUS_COLOR_MAP[item.status] || '#D96B8A' }}
                  />
                  <span className="truncate">
                    {[item.brand, statusLabel, priceText].filter(Boolean).join(' · ')}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* One-tap Balance Completion for Preorder */}
          {item.status === 'preorder' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onCompleteBalance(item)}
              className="w-full mt-3 py-2.5 px-4 rounded-2xl border border-[#E7C593] bg-[#FFF7EB] hover:bg-[#FFEFD7] text-[#9E6216] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-transform duration-[260ms] ease-[var(--ease-ios)] active:scale-97 disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              已补尾款 → 转已拥有
            </button>
          )}

          {/* Quick Status Switch */}
          <div className="mt-3">
            <div className="text-[11px] font-semibold text-[var(--ink-muted)] mb-1.5">快速切换状态</div>
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK_STATUSES.map((st) => {
                const active = item.status === st.value;
                return (
                  <button
                    key={st.value}
                    type="button"
                    disabled={busy || active}
                    onClick={() => onChangeStatus(item, st.value)}
                    className={`chip-press relative py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:cursor-default ${
                      active
                        ? 'text-white'
                        : 'bg-[var(--surface-soft)] text-[var(--ink-muted)] border border-[var(--border-lace)] hover:bg-[var(--surface-blush)]'
                    }`}
                  >
                    {active && (
                      <m.span
                        layoutId="quick-status-pill"
                        transition={IOS_SPRING_PILL}
                        className="absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{st.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

        {/* Action List */}
        <div className="mt-3 rounded-2xl border border-[var(--border-lace)] overflow-hidden divide-y divide-[#F7E7EC]">
          <button
            type="button"
            disabled={busy}
            onClick={() => onEdit(item)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white hover:bg-[var(--surface-soft)] active:bg-[var(--surface-blush)] text-sm font-semibold text-[var(--ink)] cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-2.5">
              <Edit3 className="w-4 h-4 text-[var(--accent)]" />
              编辑单品
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onTogglePrivate(item)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white hover:bg-[var(--surface-soft)] active:bg-[var(--surface-blush)] text-sm font-semibold text-[var(--ink)] cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-2.5">
              {item.is_private ? (
                <Unlock className="w-4 h-4 text-[var(--accent)]" />
              ) : (
                <Lock className="w-4 h-4 text-[var(--accent)]" />
              )}
              {item.is_private ? '取消私密（公开可见）' : '设为仅自己可见'}
            </span>
            <span className="text-[11px] text-[var(--ink-muted)]">
              {item.is_private ? '当前私密' : '当前公开'}
            </span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onPreviewImages(item)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white hover:bg-[var(--surface-soft)] active:bg-[var(--surface-blush)] text-sm font-semibold text-[var(--ink)] cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-2.5">
              <ZoomIn className="w-4 h-4 text-[var(--accent)]" />
              放大查看图片
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onViewDetail(item)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white hover:bg-[var(--surface-soft)] active:bg-[var(--surface-blush)] text-sm font-semibold text-[var(--ink)] cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-2.5">
              <Eye className="w-4 h-4 text-[var(--accent)]" />
              查看详情
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(item)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white hover:bg-[#FFF0F3] active:bg-[#FFE3EA] text-sm font-semibold text-[#B83B5E] cursor-pointer transition-colors"
          >
            <span className="inline-flex items-center gap-2.5">
              <Trash2 className="w-4 h-4" />
              删除单品
            </span>
            <ChevronRight className="w-4 h-4 text-[#B83B5E]/70" />
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="btn-soft w-full mt-2.5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
        >
          取消
        </button>
        </>
      )}
    </MotionSheetModal>
  );
}
