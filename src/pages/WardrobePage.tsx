import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Heart, Lock, Plus, Search, Sparkles } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { FadeImage } from '../components/FadeImage';
import { ItemDetailModal } from '../components/ItemDetailModal';
import { ItemFormModal } from '../components/ItemFormModal';
import { Layout } from '../components/Layout';
import { MobileColsToggle } from '../components/MobileColsToggle';
import { useAuth } from '../context/AuthContext';
import { api, type WardrobeItem } from '../lib/api';
import { assetUrl } from '../lib/config';
import {
  CATEGORIES,
  CATEGORY_SHORT_MAP,
  COLOR_HEX_MAP,
  COLOR_SWATCHES,
  SORT_OPTIONS,
  STATUS_COLOR_MAP,
  STATUS_LABEL_MAP,
  STATUS_OPTIONS,
} from '../lib/constants';
import { useMobileCols } from '../lib/useMobileCols';

const WARDROBE_PAGE_SIZE = 30;

export function WardrobePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [colorFilter, setColorFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('newest');
  const [searchText, setSearchText] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<WardrobeItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<WardrobeItem | null>(null);
  const [mobileCols, setMobileCols] = useMobileCols();
  const [visibleCount, setVisibleCount] = useState(WARDROBE_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(WARDROBE_PAGE_SIZE);
  }, [statusFilter, categoryFilter, colorFilter, sortBy, searchText]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listItems();
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useEffect(() => {
    if (searchParams.get('add') === '1') {
      setEditingItem(null);
      setShowForm(true);
      searchParams.delete('add');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length, owned: 0, preorder: 0, wishlist: 0, sold: 0 };
    for (const it of items) {
      counts[it.status] = (counts[it.status] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (colorFilter !== 'all' && item.color !== colorFilter) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.brand.toLowerCase().includes(q) &&
        !item.notes.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const copy = [...list];
    if (sortBy === 'price_desc') {
      copy.sort((a, b) => (b.total_price ?? -1) - (a.total_price ?? -1));
    } else if (sortBy === 'price_asc') {
      copy.sort((a, b) => (a.total_price ?? Number.MAX_SAFE_INTEGER) - (b.total_price ?? Number.MAX_SAFE_INTEGER));
    } else if (sortBy === 'wear_desc') {
      copy.sort((a, b) => b.wear_count - a.wear_count);
    } else if (sortBy === 'due_soon') {
      copy.sort((a, b) => (a.balance_due_date || '9999-12-31').localeCompare(b.balance_due_date || '9999-12-31'));
    }
    return copy;
  }, [items, statusFilter, categoryFilter, colorFilter, searchText, sortBy]);

  const handleSaved = (saved: WardrobeItem) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    if (selectedItem?.id === saved.id) setSelectedItem(saved);
    setShowForm(false);
    setEditingItem(null);
  };

  return (
    <Layout
      onQuickAdd={() => {
        setEditingItem(null);
        setShowForm(true);
      }}
    >
      <div className="space-y-5">
        {/* Page Heading + Summary */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
              {user?.nickname} 的衣橱
            </h1>
            <p className="text-sm text-[var(--ink-muted)] mt-1 tabular-nums">
              {items.length} 件 · 在柜 {statusCounts.owned} · 预约 {statusCounts.preorder}
            </p>
          </div>
          {user?.is_demo && (
            <div className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] bg-[var(--surface-blush)] px-3.5 py-2 rounded-full border border-[var(--border-lace)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
              含示例数据，可在设置中清空
            </div>
          )}
        </div>

        {/* Status Segmented Tabs */}
        <div className="filter-fade-edge">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 pr-6 md:pr-0">
            {STATUS_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`chip-press px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'bg-white text-[var(--ink-muted)] border border-[var(--border-lace)] hover:bg-[var(--surface-blush)]'
                  }`}
                >
                  {opt.label}
                  <span className={`ml-1.5 tabular-nums text-xs ${active ? 'text-white/90' : 'text-[var(--ink-muted)]'}`}>
                    {statusCounts[opt.value] || 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="lace-card p-3 sm:p-3.5 flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          <div className="flex items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="搜索裙子名称、品牌、备注..."
                className="w-full pl-9 pr-3.5 py-2 rounded-full border border-[var(--border-lace)] bg-[var(--surface-soft)] focus:bg-white focus:outline-none focus:border-[var(--accent)] text-sm"
              />
            </div>
            <MobileColsToggle value={mobileCols} onChange={setMobileCols} />
          </div>

          <div className="grid grid-cols-3 md:flex items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="按品类筛选"
              className="px-3 py-2 rounded-full border border-[var(--border-lace)] bg-white text-sm text-[var(--ink)]"
            >
              <option value="all">全部品类</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.short}
                </option>
              ))}
            </select>

            <select
              value={colorFilter}
              onChange={(e) => setColorFilter(e.target.value)}
              aria-label="按色系筛选"
              className="px-3 py-2 rounded-full border border-[var(--border-lace)] bg-white text-sm text-[var(--ink)]"
            >
              <option value="all">全部色系</option>
              {COLOR_SWATCHES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="排序方式"
              className="px-3 py-2 rounded-full border border-[var(--border-lace)] bg-white text-sm text-[var(--ink)]"
            >
              {SORT_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Gallery Grid */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="lace-card h-72 animate-pulse bg-[var(--surface-soft)]" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="lace-card p-10 text-center space-y-3">
            <p className="font-display text-xl font-bold text-[var(--ink)]">暂无单品</p>
            <p className="text-sm text-[var(--ink-muted)]">
              {items.length === 0 ? '点击下方按钮添加第一件单品' : '没有符合条件的单品'}
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setShowForm(true);
              }}
              className="btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              添加单品
            </button>
          </div>
        ) : (
          <div
            className={
              mobileCols === 3
                ? 'grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5'
                : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5'
            }
          >
            {filteredItems.slice(0, visibleCount).map((item) => {
              const cover = item.images[0] || '/demo-assets/strawberry-jsk.svg';
              const isCompact3 = mobileCols === 3;
              return (
                <article
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  className={`dollhouse-card lace-card-interactive cursor-pointer flex flex-col ${
                    isCompact3 ? 'p-1.5 sm:p-3.5 rounded-[18px] sm:rounded-[26px]' : 'p-2.5 sm:p-3.5'
                  }`}
                >
                  <CornerFlourishes compact={isCompact3} />
                  <div
                    className={`overflow-hidden border border-[var(--border-lace)] sm:border-2 bg-[var(--surface-soft)] ${
                      isCompact3
                        ? 'aspect-[4/5] sm:aspect-square rounded-t-[32px] sm:rounded-t-[84px] rounded-b-[11px] sm:rounded-b-[18px]'
                        : 'aspect-square rounded-t-[60px] sm:rounded-t-[84px] rounded-b-[16px] sm:rounded-b-[18px]'
                    }`}
                  >
                    <FadeImage
                      src={assetUrl(cover)}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div
                    className={`px-0.5 flex-1 flex flex-col justify-between text-center ${
                      isCompact3 ? 'pt-1.5 sm:pt-3 gap-1 sm:gap-2' : 'pt-2.5 sm:pt-3 gap-2'
                    }`}
                  >
                    <div>
                      <div
                        className={`text-[var(--ink-muted)] truncate ${
                          isCompact3 ? 'text-[10px] sm:text-xs leading-tight' : 'text-xs'
                        }`}
                      >
                        {item.brand || CATEGORY_SHORT_MAP[item.category]}
                      </div>
                      <h3
                        className={`font-bold text-[var(--ink)] mt-0.5 leading-snug ${
                          isCompact3
                            ? 'text-[11px] sm:text-[15px] truncate sm:whitespace-normal sm:line-clamp-2'
                            : 'text-sm sm:text-[15px] line-clamp-2'
                        }`}
                      >
                        {item.name}
                      </h3>
                    </div>

                    <div
                      className={`border-t border-dotted border-[var(--gold)] flex items-center justify-center flex-wrap ${
                        isCompact3
                          ? 'pt-1 sm:pt-2 gap-x-1 sm:gap-x-2 gap-y-0.5 text-[10px] sm:text-xs'
                          : 'pt-2 gap-x-2 gap-y-1 text-xs'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                        <span
                          className={`rounded-full ${isCompact3 ? 'w-1.5 h-1.5 sm:w-2 sm:h-2' : 'w-2 h-2'}`}
                          style={{ backgroundColor: STATUS_COLOR_MAP[item.status] || '#D96B8A' }}
                        />
                        <span className={isCompact3 ? 'hidden sm:inline' : ''}>
                          {STATUS_LABEL_MAP[item.status]}
                        </span>
                      </span>
                      <span className={`text-[var(--gold)] ${isCompact3 ? 'hidden sm:inline' : ''}`}>✦</span>
                      <span className="font-bold text-[var(--accent-hover)] tabular-nums truncate">
                        {item.status === 'preorder' && item.balance_price !== null
                          ? `待补 ¥${item.balance_price}`
                          : item.total_price !== null
                            ? `¥${item.total_price}`
                            : CATEGORY_SHORT_MAP[item.category]}
                      </span>
                      {(item.is_private || item.like_count > 0) && (
                        <span
                          className={`items-center gap-1.5 text-[var(--ink-muted)] tabular-nums ${
                            isCompact3 ? 'hidden sm:inline-flex' : 'inline-flex'
                          }`}
                        >
                          {item.is_private && <Lock className="w-3.5 h-3.5" aria-label="私密" />}
                          {item.like_count > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <Heart className="w-3 h-3 text-[var(--accent)] fill-[var(--accent)]" />
                              {item.like_count}
                            </span>
                          )}
                        </span>
                      )}
                      <span
                        className={`rounded-full border border-[var(--gold)] ${
                          isCompact3 ? 'hidden sm:inline-block w-2.5 h-2.5' : 'w-2.5 h-2.5'
                        }`}
                        style={{ backgroundColor: COLOR_HEX_MAP[item.color] || '#F6B5C8' }}
                        title={item.color}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && filteredItems.length > visibleCount && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + WARDROBE_PAGE_SIZE)}
              className="btn-soft px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer tabular-nums"
            >
              加载更多（已显示 {visibleCount} / {filteredItems.length}）
            </button>
          </div>
        )}
      </div>

      {showForm && (
        <ItemFormModal
          initialItem={editingItem}
          onClose={() => {
            setShowForm(false);
            setEditingItem(null);
          }}
          onSaved={handleSaved}
        />
      )}

      {selectedItem && (
        <ItemDetailModal
          item={selectedItem}
          ownerNickname={user?.nickname || '我'}
          onClose={() => setSelectedItem(null)}
          onEdit={(item) => {
            setSelectedItem(null);
            setEditingItem(item);
            setShowForm(true);
          }}
          onDeleted={(id) => setItems((prev) => prev.filter((x) => x.id !== id))}
          onUpdated={(updated) => {
            setSelectedItem(updated);
            setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
          }}
        />
      )}
    </Layout>
  );
}
