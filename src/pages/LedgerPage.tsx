import { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle2 } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { useMotion } from '../context/MotionContext';
import { api, type StatsSummary } from '../lib/api';
import { assetUrl } from '../lib/config';
import { CATEGORY_SHORT_MAP, COLOR_HEX_MAP } from '../lib/constants';

const CHART_COLORS = ['#D96B8A', '#E8A2B8', '#E4C0A2', '#9A6FD1', '#7EB5D6', '#8FC9B2', '#C98A3E', '#B79DA5'];

export function LedgerPage() {
  const { celebrate } = useMotion();
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getStats();
      setStats(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleCompleteBalance = async (itemId: number) => {
    setBusyId(itemId);
    try {
      await api.completeBalance(itemId);
      celebrate();
      await loadStats();
    } finally {
      setBusyId(null);
    }
  };

  const totalCatCount = stats?.byCategory.reduce((acc, c) => acc + c.count, 0) || 1;
  const maxBrandAmount = Math.max(1, ...(stats?.byBrand.map((b) => b.amount) || [1]));
  const maxMonthAmount = Math.max(1, ...(stats?.byMonth.map((m) => m.amount) || [1]));

  // Build SVG donut slices
  let cumulativeAngle = 0;
  const donutSegments = (stats?.byCategory || []).slice(0, 6).map((cat, idx) => {
    const ratio = cat.count / totalCatCount;
    const startAngle = cumulativeAngle;
    const sweep = ratio * 360;
    cumulativeAngle += sweep;
    const largeArc = sweep > 180 ? 1 : 0;
    const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;
    const x1 = 70 + 50 * Math.cos(toRad(startAngle));
    const y1 = 70 + 50 * Math.sin(toRad(startAngle));
    const x2 = 70 + 50 * Math.cos(toRad(startAngle + sweep - 0.5));
    const y2 = 70 + 50 * Math.sin(toRad(startAngle + sweep - 0.5));
    return {
      ...cat,
      color: CHART_COLORS[idx % CHART_COLORS.length],
      path:
        ratio >= 0.999
          ? 'M 70 20 A 50 50 0 1 1 69.9 20 Z'
          : `M 70 70 L ${x1} ${y1} A 50 50 0 ${largeArc} 1 ${x2} ${y2} Z`,
    };
  });

  return (
    <Layout>
      <div className="space-y-6">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
          账本
        </h1>

        {loading || !stats ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="lace-card h-28 animate-pulse bg-[var(--surface-soft)]" />
            ))}
          </div>
        ) : (
          <>
            {/* Due Reminders */}
            {stats.dueReminders.length > 0 && (
              <section className="dollhouse-card p-5 bg-[var(--surface-blush)] space-y-3">
                <CornerFlourishes />
                <div className="flex items-center gap-2 font-semibold text-[var(--ink)]">
                  <BellRing className="w-5 h-5 text-[var(--status-preorder)]" />
                  <h2>近期尾款提醒</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {stats.dueReminders.map((rem) => (
                    <div
                      key={rem.id}
                      className="bg-white rounded-2xl p-3.5 border border-[var(--border-lace)] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={assetUrl(rem.thumbnail || '/demo-assets/vanilla-op.svg')}
                          alt={rem.name}
                          className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[var(--border-lace)]"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{rem.name}</div>
                          <div className="text-xs text-[var(--ink-muted)] tabular-nums mt-0.5">
                            {rem.daysLeft < 0
                              ? `已过截止 ${Math.abs(rem.daysLeft)} 天`
                              : rem.daysLeft === 0
                                ? '今天截止'
                                : `还剩 ${rem.daysLeft} 天`}{' '}
                            · 尾款 ¥{rem.balance_price ?? 0}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === rem.id}
                        onClick={() => handleCompleteBalance(rem.id)}
                        className="btn-primary inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        已补尾款
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 4 Financial Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="lace-card p-4 sm:p-5">
                <div className="text-xs text-[var(--ink-muted)]">已拥有总投入</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[var(--accent-hover)] tabular-nums mt-1">
                  ¥{stats.totals.ownedSpend.toLocaleString('zh-CN')}
                </div>
                <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                  共 {stats.counts.owned} 件在柜单品
                </div>
              </div>

              <div className="lace-card p-4 sm:p-5">
                <div className="text-xs text-[var(--ink-muted)]">待补尾款总额</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#B3752E] tabular-nums mt-1">
                  ¥{stats.totals.pendingBalance.toLocaleString('zh-CN')}
                </div>
                <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                  {stats.counts.preorder} 件预约中（已付定金 ¥{stats.totals.depositPaidOnPreorders}）
                </div>
              </div>

              <div className="lace-card p-4 sm:p-5">
                <div className="text-xs text-[var(--ink-muted)]">心愿单预算</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[#7C53B5] tabular-nums mt-1">
                  ¥{stats.totals.wishlistBudget.toLocaleString('zh-CN')}
                </div>
                <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                  共 {stats.counts.wishlist} 件种草中
                </div>
              </div>

              <div className="lace-card p-4 sm:p-5">
                <div className="text-xs text-[var(--ink-muted)]">已出闲置回血</div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)] tabular-nums mt-1">
                  ¥{stats.totals.soldRecovery.toLocaleString('zh-CN')}
                </div>
                <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                  共 {stats.counts.sold} 件已出
                </div>
              </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Category Donut */}
              <section className="lace-card p-5 space-y-4">
                <h2 className="font-display text-xl font-bold">品类结构占比</h2>
                {stats.byCategory.length === 0 ? (
                  <p className="text-sm text-[var(--ink-muted)]">暂无数据</p>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center gap-6">
                    <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0" aria-label="品类占比图">
                      {donutSegments.map((seg) => (
                        <path key={seg.category} d={seg.path} fill={seg.color} />
                      ))}
                      <circle cx="70" cy="70" r="30" fill="#FFFFFF" />
                      <text
                        x="70"
                        y="68"
                        textAnchor="middle"
                        className="text-xs fill-[#7A5460]"
                      >
                        在柜+预约
                      </text>
                      <text
                        x="70"
                        y="85"
                        textAnchor="middle"
                        className="text-sm font-bold fill-[#3D242C]"
                      >
                        {totalCatCount} 件
                      </text>
                    </svg>
                    <div className="flex-1 w-full space-y-2">
                      {donutSegments.map((seg) => (
                        <div key={seg.category} className="flex items-center justify-between text-sm">
                          <span className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full" style={{ backgroundColor: seg.color }} />
                            <span>{CATEGORY_SHORT_MAP[seg.category] || seg.category}</span>
                          </span>
                          <span className="tabular-nums text-[var(--ink-muted)]">
                            {seg.count} 件 · ¥{Math.round(seg.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Top Brands Bar */}
              <section className="lace-card p-5 space-y-4">
                <h2 className="font-display text-xl font-bold">品牌收藏分布</h2>
                {stats.byBrand.length === 0 ? (
                  <p className="text-sm text-[var(--ink-muted)]">暂无数据</p>
                ) : (
                  <div className="space-y-3">
                    {stats.byBrand.map((b, idx) => {
                      const pct = Math.max(8, Math.round((b.amount / maxBrandAmount) * 100));
                      return (
                        <div key={b.brand} className="space-y-1">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium truncate max-w-[60%]">{b.brand}</span>
                            <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                              {b.count} 件 · ¥{Math.round(b.amount)}
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[var(--surface-blush)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--accent)] ledger-bar-grow"
                              style={{
                                width: `${pct}%`,
                                animationDelay: `${Math.min(idx, 8) * 45}ms`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Color Palette */}
              <section className="lace-card p-5 space-y-4">
                <h2 className="font-display text-xl font-bold">衣橱色系调色盘</h2>
                {stats.byColor.length === 0 ? (
                  <p className="text-sm text-[var(--ink-muted)]">暂无数据</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {stats.byColor.map((c) => (
                      <div
                        key={c.color}
                        className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)]"
                      >
                        <span
                          className="w-6 h-6 rounded-full border border-[var(--gold)] shrink-0"
                          style={{ backgroundColor: COLOR_HEX_MAP[c.color] || '#F6B5C8' }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{c.color}</div>
                          <div className="text-xs text-[var(--ink-muted)] tabular-nums">{c.count} 件</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Monthly Trend */}
              <section className="lace-card p-5 space-y-4">
                <h2 className="font-display text-xl font-bold">近期月度入手趋势</h2>
                {stats.byMonth.length === 0 ? (
                  <p className="text-sm text-[var(--ink-muted)]">暂无数据</p>
                ) : (
                  <div className="h-44 flex items-end gap-2.5 pt-4">
                    {stats.byMonth.map((m) => {
                      const heightPct = Math.max(12, Math.round((m.amount / maxMonthAmount) * 100));
                      return (
                        <div key={m.month} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                          <span className="text-[11px] text-[var(--ink-muted)] tabular-nums truncate">
                            ¥{Math.round(m.amount)}
                          </span>
                          <div className="w-full h-28 flex items-end justify-center">
                            <div
                              className="w-full max-w-[34px] rounded-t-xl bg-[#EE9AB2] hover:bg-[var(--accent)] transition-colors"
                              style={{ height: `${heightPct}%` }}
                              title={`${m.month}: ${m.count} 件 / ¥${Math.round(m.amount)}`}
                            />
                          </div>
                          <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                            {m.month.slice(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
