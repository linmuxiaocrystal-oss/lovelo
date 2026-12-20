import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { Lock } from 'lucide-react';
import { CameoBrand, CornerFlourishes } from '../components/DollhouseDecor';
import { ItemDetailModal } from '../components/ItemDetailModal';
import { LaceDivider } from '../components/LaceDivider';
import { MobileColsToggle } from '../components/MobileColsToggle';
import { api, type UserPublic, type WardrobeItem } from '../lib/api';
import { assetUrl } from '../lib/config';
import { CATEGORY_SHORT_MAP, STATUS_COLOR_MAP, STATUS_LABEL_MAP } from '../lib/constants';
import { useMobileCols } from '../lib/useMobileCols';

export function PublicSharePage() {
  const { slug } = useParams();
  const [owner, setOwner] = useState<UserPublic | null>(null);
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedItem, setSelectedItem] = useState<WardrobeItem | null>(null);
  const [mobileCols, setMobileCols] = useMobileCols();

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    api
      .getPublicShare(slug)
      .then((res) => {
        setOwner(res.owner);
        setItems(res.items);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : '公开衣橱加载失败');
      })
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div className="min-h-dvh text-[var(--ink)]">
      <header className="sticky top-0 z-20">
        <div className="bg-white/95 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <Link to="/" className="transition-transform duration-200 hover:scale-[1.03]">
              <CameoBrand />
            </Link>
            <Link to="/auth" className="btn-soft px-4 py-1.5 rounded-full text-sm font-semibold">
              打开我的衣橱
            </Link>
          </div>
        </div>
        <LaceDivider />
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {loading ? (
          <div className="lace-card h-56 animate-pulse bg-[var(--surface-soft)]" />
        ) : error || !owner ? (
          <div className="lace-card p-10 text-center space-y-3">
            <p className="font-display text-2xl font-bold">{error || '无法查看此公开衣橱'}</p>
            <p className="text-sm text-[var(--ink-muted)]">链接可能已失效或主人暂时关闭了公开展示</p>
            <Link to="/" className="btn-primary inline-block px-5 py-2 rounded-full text-sm font-semibold">
              前往 LOVELO
            </Link>
          </div>
        ) : (
          <>
            <div className="dollhouse-card p-6 bg-[var(--surface-blush)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <CornerFlourishes />
              <div className="flex items-center gap-4">
                {owner.avatar_url ? (
                  <img
                    src={assetUrl(owner.avatar_url)}
                    alt={owner.nickname}
                    className="w-16 h-16 rounded-2xl object-cover border border-[var(--border-lace)] bg-white"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-white text-[var(--accent-hover)] font-display text-3xl font-bold flex items-center justify-center">
                    {owner.nickname.slice(0, 1)}
                  </div>
                )}
                <div>
                  <h1 className="font-display text-3xl font-bold">{owner.nickname} 的公开衣橱</h1>
                  {owner.bio && (
                    <p className="text-sm text-[var(--ink-muted)] mt-1">{owner.bio}</p>
                  )}
                  {owner.hide_prices_from_friends && (
                    <p className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] mt-1">
                      <Lock className="w-3.5 h-3.5" /> 已隐藏价格
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm text-[var(--ink-muted)] tabular-nums">
                  公开收藏 {items.length} 件
                </div>
                <MobileColsToggle value={mobileCols} onChange={setMobileCols} />
              </div>
            </div>

            <div
              className={
                mobileCols === 3
                  ? 'grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5'
                  : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5'
              }
            >
              {items.map((item) => {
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
                        className={`border-t border-dotted border-[var(--gold)] flex items-center justify-center ${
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
                        {!item.price_hidden && item.total_price !== null ? (
                          <>
                            <span className={`text-[var(--gold)] ${isCompact3 ? 'hidden sm:inline' : ''}`}>✦</span>
                            <span className="font-bold text-[var(--accent-hover)] tabular-nums truncate">
                              ¥{item.total_price}
                            </span>
                          </>
                        ) : (
                          <span className={`text-[var(--ink-muted)] ${isCompact3 ? 'inline sm:hidden' : 'hidden'}`}>
                            {CATEGORY_SHORT_MAP[item.category]}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </main>

      <AnimatePresence>
        {selectedItem && owner && (
          <ItemDetailModal
            item={selectedItem}
            ownerNickname={owner.nickname}
            readOnlyPublic
            onClose={() => setSelectedItem(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
