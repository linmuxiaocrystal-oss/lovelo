import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import { ArrowLeft, Heart, Lock, MessageCircleHeart } from 'lucide-react';
import { CoordDetailModal } from '../components/CoordDetailModal';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { GuestbookBoard } from '../components/GuestbookBoard';
import { ItemDetailModal } from '../components/ItemDetailModal';
import { Layout } from '../components/Layout';
import { MobileColsToggle } from '../components/MobileColsToggle';
import { api, type CoordEntry, type UserPublic, type WardrobeItem } from '../lib/api';
import { assetUrl } from '../lib/config';
import {
  CATEGORY_SHORT_MAP,
  COLOR_HEX_MAP,
  STATUS_COLOR_MAP,
  STATUS_LABEL_MAP,
  STATUS_OPTIONS,
} from '../lib/constants';
import { useMobileCols } from '../lib/useMobileCols';
import { IOS_PANEL_FADE, IOS_SPRING_PILL } from '../lib/motion';

export function FriendWardrobePage() {
  const { userId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [owner, setOwner] = useState<UserPublic | null>(null);
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [coords, setCoords] = useState<CoordEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<'items' | 'coords' | 'guestbook'>(
    initialTab === 'guestbook' || initialTab === 'coords' ? initialTab : 'items',
  );
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedItem, setSelectedItem] = useState<WardrobeItem | null>(null);
  const [selectedCoord, setSelectedCoord] = useState<CoordEntry | null>(null);
  const [mobileCols, setMobileCols] = useMobileCols();

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'guestbook' || t === 'coords' || t === 'items') {
      setTab(t);
    }
  }, [searchParams]);

  useEffect(() => {
    const rawItem = searchParams.get('item');
    if (!rawItem || loading || items.length === 0) return;
    const targetId = Number(rawItem);
    if (!Number.isInteger(targetId)) return;
    const found = items.find((i) => i.id === targetId);
    if (found) {
      setSelectedItem(found);
      setTab('items');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('item');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loading, items]);

  useEffect(() => {
    const rawCoord = searchParams.get('coord');
    if (!rawCoord || loading || coords.length === 0) return;
    const targetId = Number(rawCoord);
    if (!Number.isInteger(targetId)) return;
    const found = coords.find((c) => c.id === targetId);
    if (found) {
      setSelectedCoord(found);
      setTab('coords');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('coord');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loading, coords]);

  const handleToggleCoordLike = async (coord: CoordEntry) => {
    try {
      const res = await api.toggleCoordLike(coord.id);
      const updated = { ...coord, liked_by_me: res.liked, like_count: res.like_count };
      setCoords((prev) => prev.map((c) => (c.id === coord.id ? updated : c)));
      if (selectedCoord?.id === coord.id) setSelectedCoord(updated);
    } catch {
      // ignore silently
    }
  };

  const switchTab = (nextTab: 'items' | 'coords' | 'guestbook') => {
    setTab(nextTab);
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'items') {
      next.delete('tab');
    } else {
      next.set('tab', nextTab);
    }
    setSearchParams(next, { replace: true });
  };

  const loadCloset = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getFriendWardrobe(Number(userId));
      setOwner(res.owner);
      setItems(res.items);
      setCoords(res.coords);
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法加载好友衣橱');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadCloset();
  }, [loadCloset]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return items;
    return items.filter((i) => i.status === statusFilter);
  }, [items, statusFilter]);

  return (
    <Layout>
      <div className="space-y-5">
        <Link
          to="/friends"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回亲友圈
        </Link>

        {loading ? (
          <div className="lace-card h-56 animate-pulse bg-[var(--surface-soft)]" />
        ) : error || !owner ? (
          <div className="lace-card p-8 text-center space-y-2">
            <p className="font-semibold text-[#B83B5E]">{error || '未找到该亲友衣橱'}</p>
            <Link to="/friends" className="btn-soft inline-block px-5 py-2 rounded-full text-sm font-semibold">
              回到亲友圈
            </Link>
          </div>
        ) : (
          <>
            {/* Friend Profile Header */}
            <div className="dollhouse-card p-5 sm:p-6 bg-[var(--surface-blush)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <CornerFlourishes />
              <div className="flex items-center gap-4">
                {owner.avatar_url ? (
                  <img
                    src={assetUrl(owner.avatar_url)}
                    alt={owner.nickname}
                    className="w-16 h-16 rounded-2xl object-cover border border-[var(--border-lace)] bg-white shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-white text-[var(--accent-hover)] font-display text-3xl font-bold flex items-center justify-center shrink-0">
                    {owner.nickname.slice(0, 1)}
                  </div>
                )}
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
                    {owner.nickname} 的衣橱
                  </h1>
                  {owner.bio && (
                    <p className="text-sm text-[var(--ink-muted)] mt-0.5">{owner.bio}</p>
                  )}
                  {owner.hide_prices_from_friends && (
                    <p className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] mt-1">
                      <Lock className="w-3.5 h-3.5" /> 已隐藏价格
                    </p>
                  )}
                </div>
              </div>

              <div className="inline-flex p-1 rounded-full bg-white/90 border border-[var(--border-lace)] self-start max-w-full overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => switchTab('items')}
                  className={`chip-press relative px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                    tab === 'items' ? 'text-white' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {tab === 'items' && (
                    <m.span
                      layoutId="friend-wardrobe-tab-pill"
                      transition={IOS_SPRING_PILL}
                      className="absolute inset-0 rounded-full glass-accent-pill"
                    />
                  )}
                  <span className="relative z-10">裙子图鉴 ({items.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('coords')}
                  className={`chip-press relative px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                    tab === 'coords' ? 'text-white' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {tab === 'coords' && (
                    <m.span
                      layoutId="friend-wardrobe-tab-pill"
                      transition={IOS_SPRING_PILL}
                      className="absolute inset-0 rounded-full glass-accent-pill"
                    />
                  )}
                  <span className="relative z-10">穿搭日记 ({coords.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('guestbook')}
                  className={`chip-press relative px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                    tab === 'guestbook' ? 'text-white' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {tab === 'guestbook' && (
                    <m.span
                      layoutId="friend-wardrobe-tab-pill"
                      transition={IOS_SPRING_PILL}
                      className="absolute inset-0 rounded-full glass-accent-pill"
                    />
                  )}
                  <span className="relative z-10">留言板</span>
                </button>
              </div>
            </div>

            <m.div
              key={tab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: IOS_PANEL_FADE }}
              className="space-y-4"
            >
            {tab === 'items' ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 flex-1">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = statusFilter === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setStatusFilter(opt.value)}
                          className={`chip-press relative px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap cursor-pointer ${
                            active
                              ? 'text-white border border-transparent'
                              : 'glass-pill text-[var(--ink-muted)] hover:bg-[var(--surface-blush)]'
                          }`}
                        >
                          {active && (
                            <m.span
                              layoutId="friend-status-pill"
                              transition={IOS_SPRING_PILL}
                              className="absolute inset-0 rounded-full glass-accent-pill"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <MobileColsToggle value={mobileCols} onChange={setMobileCols} />
                </div>

                {filteredItems.length === 0 ? (
                  <div className="lace-card p-8 text-center text-sm text-[var(--ink-muted)]">
                    TA 在这个分类下还没有公开的单品
                  </div>
                ) : (
                  <div
                    className={
                      mobileCols === 3
                        ? 'grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5'
                        : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5'
                    }
                  >
                    {filteredItems.map((item, index) => {
                      const isCompact3 = mobileCols === 3;
                      return (
                        <article
                          key={item.id}
                          onClick={() => setSelectedItem(item)}
                          className={`dollhouse-card lace-card-interactive card-stagger cursor-pointer flex flex-col ${
                            isCompact3 ? 'p-1.5 sm:p-3.5 rounded-[18px] sm:rounded-[26px]' : 'p-2.5 sm:p-3.5'
                          }`}
                          style={{ '--stagger-i': Math.min(index, 6) } as CSSProperties}
                        >
                          <CornerFlourishes compact={isCompact3} />
                          <div
                            className={`overflow-hidden border border-[var(--border-lace)] sm:border-2 bg-white/95 ${
                              isCompact3
                                ? 'aspect-[4/5] sm:aspect-square rounded-t-[32px] sm:rounded-t-[84px] rounded-b-[11px] sm:rounded-b-[18px]'
                                : 'aspect-square rounded-t-[60px] sm:rounded-t-[84px] rounded-b-[16px] sm:rounded-b-[18px]'
                            }`}
                          >
                            <img
                              src={assetUrl(item.images[0] || '/demo-assets/strawberry-jsk.svg')}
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
                                className={`font-bold mt-0.5 ${
                                  isCompact3
                                    ? 'text-[11px] sm:text-sm truncate sm:whitespace-normal sm:line-clamp-2'
                                    : 'text-sm line-clamp-2'
                                }`}
                              >
                                {item.name}
                              </h3>
                            </div>

                            <div
                              className={`border-t border-dotted border-[var(--gold)] flex items-center justify-center flex-wrap ${
                                isCompact3 ? 'pt-1 sm:pt-2 gap-1 sm:gap-2 text-[10px] sm:text-xs' : 'pt-2 gap-2 text-xs'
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
                              <span className="font-medium text-[var(--ink-muted)] tabular-nums truncate">
                                {item.price_hidden
                                  ? CATEGORY_SHORT_MAP[item.category]
                                  : item.total_price !== null
                                    ? `¥${item.total_price}`
                                    : CATEGORY_SHORT_MAP[item.category]}
                              </span>
                              <span
                                className={`items-center gap-1.5 text-[var(--ink-muted)] tabular-nums ${
                                  isCompact3 ? 'hidden sm:inline-flex' : 'inline-flex'
                                }`}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-[var(--gold)]"
                                  style={{ backgroundColor: COLOR_HEX_MAP[item.color] || '#F6B5C8' }}
                                />
                                <span className="inline-flex items-center gap-0.5">
                                  <Heart
                                    className={`w-3.5 h-3.5 ${
                                      item.liked_by_me ? 'text-[var(--accent)] fill-[var(--accent)]' : ''
                                    }`}
                                  />
                                  {item.like_count}
                                </span>
                              </span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            ) : tab === 'guestbook' ? (
              <GuestbookBoard ownerId={owner.id} ownerNickname={owner.nickname} />
            ) : coords.length === 0 ? (
              <div className="lace-card p-8 text-center text-sm text-[var(--ink-muted)]">
                TA 还没有公开的穿搭日记
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {coords.map((c) => (
                  <article
                    key={c.id}
                    onClick={() => setSelectedCoord(c)}
                    className="lace-card lace-card-interactive overflow-hidden flex flex-col sm:flex-row cursor-pointer"
                  >
                    <div className="sm:w-44 aspect-square bg-[var(--surface-soft)] shrink-0">
                      <img
                        src={assetUrl(
                          c.photos[0] || c.items[0]?.thumbnail || '/demo-assets/coord-teaparty.svg',
                        )}
                        alt={c.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                          {c.worn_date} {c.occasion ? `· ${c.occasion}` : ''}
                        </div>
                        <h3 className="font-display text-xl font-bold">{c.title}</h3>
                        {c.notes && <p className="text-sm text-[var(--ink-muted)] line-clamp-2">{c.notes}</p>}
                        {c.items.length > 0 && (
                          <p className="text-xs text-[var(--ink-muted)]">关联单品 {c.items.length} 件</p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-dotted border-[var(--gold)]/60 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleCoordLike(c);
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                            c.liked_by_me
                              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                              : 'bg-[var(--surface-soft)] text-[var(--ink-muted)] border-[var(--border-lace)] hover:bg-[var(--surface-blush)]'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${c.liked_by_me ? 'fill-current' : ''}`} />
                          <span className="tabular-nums">{c.like_count ?? 0}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCoord(c);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-white/90 border border-[var(--border-lace)] text-[var(--accent-hover)] hover:bg-[var(--surface-blush)] cursor-pointer transition-colors"
                        >
                          <MessageCircleHeart className="w-3.5 h-3.5" />
                          <span>留言 / 回复</span>
                          <span className="tabular-nums">({c.comment_count ?? 0})</span>
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
            </m.div>
          </>
        )}
      </div>

      <AnimatePresence>
        {selectedItem && owner && (
          <ItemDetailModal
            item={selectedItem}
            ownerNickname={owner.nickname}
            onClose={() => setSelectedItem(null)}
            onUpdated={(updated) => {
              setSelectedItem(updated);
              setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedCoord && owner && (
          <CoordDetailModal
            coord={selectedCoord}
            ownerNickname={owner.nickname}
            onClose={() => setSelectedCoord(null)}
            onUpdated={(updated) => {
              setSelectedCoord(updated);
              setCoords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
            }}
          />
        )}
      </AnimatePresence>
    </Layout>
  );
}
