import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, RefreshCw } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api, type StatsSummary, type WardrobeItem } from '../lib/api';
import { saveDataUrlImage } from '../lib/native';
import { generateWardrobePoster, type PosterScope } from '../lib/posterGenerator';

const SCOPE_OPTIONS: Array<{ value: PosterScope; label: string }> = [
  { value: 'owned_preorder', label: '在柜与预约' },
  { value: 'owned', label: '仅已拥有' },
  { value: 'all', label: '全部单品' },
];

export function PosterPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [scope, setScope] = useState<PosterScope>('owned_preorder');
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([api.listItems(), api.getStats()])
      .then(([itemsRes, statsRes]) => {
        setItems(itemsRes.items);
        setStats(statsRes);
      })
      .finally(() => setLoading(false));
  }, []);

  const buildPoster = useCallback(async () => {
    if (!user || loading) return;
    setRendering(true);
    try {
      const url = await generateWardrobePoster(user.nickname, items, stats, { scope });
      setPosterUrl(url);
    } finally {
      setRendering(false);
    }
  }, [user, loading, items, stats, scope]);

  useEffect(() => {
    buildPoster();
  }, [buildPoster]);

  if (!user) return null;

  const scopedCount =
    scope === 'owned'
      ? items.filter((i) => i.status === 'owned').length
      : scope === 'all'
        ? items.length
        : items.filter((i) => i.status === 'owned' || i.status === 'preorder').length;

  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-5">
        <Link
          to="/me"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的
        </Link>

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
          衣橱总结海报
        </h1>

        {/* Scope Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-full bg-white border border-[var(--border-lace)]">
            {SCOPE_OPTIONS.map((opt) => {
              const active = scope === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setScope(opt.value)}
                  className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                    active ? 'bg-[var(--accent)] text-white shadow-xs' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs text-[var(--ink-muted)] tabular-nums">
            当前范围共 {scopedCount} 件单品
          </span>
        </div>

        {/* Poster Preview */}
        <section className="dollhouse-card p-5 sm:p-6 space-y-4 text-center">
          <CornerFlourishes />
          {loading || rendering ? (
            <div className="aspect-[960/1320] max-w-sm mx-auto rounded-2xl bg-[var(--surface-soft)] animate-pulse flex items-center justify-center text-sm text-[var(--ink-muted)]">
              生成中...
            </div>
          ) : scopedCount === 0 ? (
            <div className="py-12 space-y-3">
              <p className="font-semibold">当前范围内暂无单品</p>
              <Link to="/" className="btn-primary inline-block px-5 py-2 rounded-full text-sm font-semibold">
                回到衣橱
              </Link>
            </div>
          ) : posterUrl ? (
            <>
              <img
                src={posterUrl}
                alt="LOVELO 衣橱总结海报"
                className="max-w-sm w-full mx-auto rounded-2xl border border-[var(--border-lace)] shadow-sm"
              />
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={buildPoster}
                  className="btn-soft inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  重新排版
                </button>
                <button
                  type="button"
                  onClick={() => saveDataUrlImage(posterUrl, `LOVELO-${user.nickname}-${scope}.png`)}
                  className="btn-primary inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  保存图片
                </button>
              </div>
            </>
          ) : null}
        </section>
      </div>
    </Layout>
  );
}
