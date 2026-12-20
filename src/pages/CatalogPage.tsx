import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  BookmarkPlus,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AutocompleteInput } from '../components/AutocompleteInput';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { FadeImage } from '../components/FadeImage';
import { useFeedback } from '../components/FeedbackProvider';
import { ImageLightbox } from '../components/ImageLightbox';
import { ItemFormModal } from '../components/ItemFormModal';
import { LaceDivider } from '../components/LaceDivider';
import { MotionSheetModal } from '../components/MotionOverlay';
import { Layout } from '../components/Layout';
import { MobileColsToggle } from '../components/MobileColsToggle';
import { useAuth } from '../context/AuthContext';
import { api, type CatalogItem } from '../lib/api';
import { assetUrl } from '../lib/config';
import {
  CATEGORIES,
  CATEGORY_LABEL_MAP,
  CATEGORY_SHORT_MAP,
  COLOR_HEX_MAP,
  COLOR_SWATCHES,
  LOLITA_BRANDS,
  STYLE_TAGS,
  SUPPORTED_IMPORT_STORES,
} from '../lib/constants';
import { compressImageFile } from '../lib/imageCompress';
import { useMobileCols } from '../lib/useMobileCols';

const CATALOG_PAGE_SIZE = 24;

export function CatalogPage() {
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';

  const [items, setItems] = useState<CatalogItem[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [q, setQ] = useState('');
  const [brandFilter, setBrandFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [mobileCols, setMobileCols] = useMobileCols();

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);

  // Selected catalog item detail modal
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  // Create wardrobe item prefilled from catalog
  const [prefillCatalog, setPrefillCatalog] = useState<CatalogItem | null>(null);

  // Admin: create/edit catalog modal
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [editingCat, setEditingCat] = useState<CatalogItem | null>(null);
  const [catName, setCatName] = useState('');
  const [catBrand, setCatBrand] = useState('');
  const [catCategory, setCatCategory] = useState('JSK');
  const [catColor, setCatColor] = useState('樱花粉');
  const [catStyle, setCatStyle] = useState('甜系');
  const [catYear, setCatYear] = useState('');
  const [catPrice, setCatPrice] = useState('');
  const [catImages, setCatImages] = useState<string[]>([]);
  const [catNotes, setCatNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [savingCat, setSavingCat] = useState(false);
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  // Admin: CSV import modal
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);

  // Lolibrary link import modal (all users)
  const [showLoliModal, setShowLoliModal] = useState(false);
  const [loliUrlsText, setLoliUrlsText] = useState('');
  const [importingLoli, setImportingLoli] = useState(false);

  const loadCatalog = useCallback(
    async (targetPage = 1, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await api.listCatalog({
          q,
          brand: brandFilter,
          category: catFilter,
          page: String(targetPage),
          pageSize: String(CATALOG_PAGE_SIZE),
        });
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setBrands(res.brands);
        setPage(targetPage);
        setTotal(res.total ?? res.items.length);
        setHasMore(Boolean(res.hasMore));
      } catch (err) {
        setError(err instanceof Error ? err.message : '图鉴库加载失败');
      } finally {
        if (append) setLoadingMore(false);
        else setLoading(false);
      }
    },
    [q, brandFilter, catFilter],
  );

  useEffect(() => {
    loadCatalog(1, false);
  }, [loadCatalog]);

  const handleSyncMine = async () => {
    setSyncing(true);
    setNotice('');
    setError('');
    try {
      const res = await api.syncMineToCatalog();
      setNotice(`同步完成：新增 ${res.added} 款，跳过 ${res.skipped} 款`);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : '同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleAddToWishlist = async (cat: CatalogItem) => {
    setError('');
    try {
      await api.catalogToWishlist(cat.id);
      toast(`已将「${cat.name}」加入心愿单`);
      setSelected(null);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : '加入失败');
    }
  };

  const openAdminEdit = (cat: CatalogItem | null) => {
    setEditingCat(cat);
    setCatName(cat?.name || '');
    setCatBrand(cat?.brand || '');
    setCatCategory(cat?.category || 'JSK');
    setCatColor(cat?.color || '樱花粉');
    setCatStyle(cat?.style_tag || '甜系');
    setCatYear(cat?.release_year || '');
    setCatPrice(cat?.reference_price !== null && cat?.reference_price !== undefined ? String(cat.reference_price) : '');
    setCatImages(cat?.images || []);
    setCatNotes(cat?.notes || '');
    setSelected(null);
    setShowAdminModal(true);
  };

  const handleUploadCatImage = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const compressed = await Promise.all(Array.from(files).slice(0, 6).map((f) => compressImageFile(f)));
      const urls = await api.uploadFiles(compressed);
      setCatImages((prev) => [...prev, ...urls].slice(0, 12));
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传图片失败');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveCatalog = async (e: FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSavingCat(true);
    setError('');
    try {
      const payload = {
        name: catName.trim(),
        brand: catBrand.trim(),
        category: catCategory,
        color: catColor,
        style_tag: catStyle,
        release_year: catYear.trim(),
        reference_price: catPrice !== '' ? Number(catPrice) : null,
        images: catImages,
        notes: catNotes.trim(),
      };
      if (editingCat) {
        await api.updateCatalogItem(editingCat.id, payload);
        setNotice(`已更新图鉴款式「${catName.trim()}」`);
      } else {
        const res = await api.createCatalogItem(payload);
        setNotice(res.existed ? `图鉴中已存在「${catName.trim()}」，已为你合并更新` : `已收录新款式「${catName.trim()}」`);
      }
      setShowAdminModal(false);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存图鉴失败');
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCatalog = async (cat: CatalogItem) => {
    const ok = await confirm({
      title: '删除图鉴款式？',
      message: `确定从公共图鉴库删除「${cat.name}」吗？（不影响个人衣橱已入库单品）`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    await api.deleteCatalogItem(cat.id);
    setSelected(null);
    toast(`已移除「${cat.name}」`, 'default');
    await loadCatalog();
  };

  const downloadCsvTemplate = () => {
    const csv =
      '\uFEFF名称,品牌,品类,色系,风格,发售年份,参考价,图片路径,简介\n' +
      '草莓牛奶糖 JSK,Angelic Pretty,JSK,樱花粉,甜系,2025,1880,,甜美草莓印花\n' +
      '月光蕾丝长袖 OP,Baby,OP,奶白,古典,2024,1950,,优雅古典茶会款\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lovelo-catalog-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFile = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    const text = await files[0].text();
    setCsvText(text);
  };

  const handleImportCsv = async (e: FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setImportingCsv(true);
    setError('');
    try {
      const res = await api.importCatalogCsv(csvText);
      setNotice(`CSV 批量导入完成：成功新增 ${res.added} 款，跳过 ${res.skipped} 款重复条目`);
      setShowCsvModal(false);
      setCsvText('');
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV 导入失败');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleImportLolibraryBatch = async (e: FormEvent) => {
    e.preventDefault();
    const urls = loliUrlsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.length === 0) return;
    if (urls.length > 10) {
      setError('单次最多支持粘贴 10 条 Lolibrary 链接');
      return;
    }
    setImportingLoli(true);
    setError('');
    setNotice('');
    try {
      const res = await api.importLolibraryUrls(urls, true);
      const failNote = res.failed.length > 0 ? `，${res.failed.length} 条失败` : '';
      setNotice(`导入完成：新增 ${res.added} 款，跳过 ${res.skipped} 款${failNote}`);
      setShowLoliModal(false);
      setLoliUrlsText('');
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lolibrary 导入失败');
    } finally {
      setImportingLoli(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-5">
        <Link
          to="/me"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
            公共图鉴库
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLoliModal(true)}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              导入官网 / 图鉴链接
            </button>

            <button
              type="button"
              onClick={handleSyncMine}
              disabled={syncing}
              className="btn-soft inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? '同步中...' : '同步我的公开裙子'}
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => openAdminEdit(null)}
                  className="btn-soft inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[var(--accent)]" />
                  新增图鉴款式
                </button>
                <button
                  type="button"
                  onClick={() => setShowCsvModal(true)}
                  className="btn-soft inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[var(--accent)]" />
                  批量导入 CSV
                </button>
              </>
            )}
          </div>
        </div>

        {notice && (
          <div className="px-4 py-3 rounded-2xl bg-[#EEF8F2] border border-[#BEE2CD] text-sm text-[#397354]">
            {notice}
          </div>
        )}
        {error && (
          <div className="px-4 py-3 rounded-2xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
            {error}
          </div>
        )}

        {/* Filter Bar */}
        <div className="lace-card p-3 sm:p-3.5 flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          <div className="flex items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜款式名称、品牌、色系..."
                className="w-full pl-9 pr-3.5 py-2 rounded-full border border-[var(--border-lace)] bg-[var(--surface-soft)] focus:bg-white focus:outline-none focus:border-[var(--accent)] text-sm"
              />
            </div>
            <MobileColsToggle value={mobileCols} onChange={setMobileCols} />
          </div>

          <div className="grid grid-cols-2 md:flex items-center gap-2">
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="px-3 py-2 rounded-full border border-[var(--border-lace)] bg-white text-sm"
            >
              <option value="all">全部品牌</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 rounded-full border border-[var(--border-lace)] bg-white text-sm"
            >
              <option value="all">全部品类</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.short}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Catalog Grid */}
        {loading ? (
          <div className="grid grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="lace-card h-52 animate-pulse bg-[var(--surface-soft)]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="lace-card p-10 text-center">
            <p className="font-display text-xl font-bold">暂无匹配款式</p>
          </div>
        ) : (
          <div
            className={
              mobileCols === 3
                ? 'grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-5'
                : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5'
            }
          >
            {items.map((cat, index) => {
              const isCompact3 = mobileCols === 3;
              const cover = cat.images[0] || '/demo-assets/strawberry-jsk.svg';
              return (
                <article
                  key={cat.id}
                  onClick={() => {
                    setSelected(cat);
                    setSelectedPhotoIdx(0);
                  }}
                  className={`dollhouse-card lace-card-interactive card-stagger cursor-pointer flex flex-col ${
                    isCompact3 ? 'p-1.5 sm:p-3.5 rounded-[18px] sm:rounded-[26px]' : 'p-2.5 sm:p-3.5'
                  }`}
                  style={{ '--stagger-i': Math.min(index, 6) } as CSSProperties}
                >
                  <CornerFlourishes compact={isCompact3} />
                  <div
                    className={`overflow-hidden border border-[var(--border-lace)] sm:border-2 bg-[var(--surface-soft)] ${
                      isCompact3
                        ? 'aspect-[4/5] sm:aspect-square rounded-t-[32px] sm:rounded-t-[84px] rounded-b-[11px] sm:rounded-b-[18px]'
                        : 'aspect-square rounded-t-[60px] sm:rounded-t-[84px] rounded-b-[16px] sm:rounded-b-[18px]'
                    }`}
                  >
                    <FadeImage src={assetUrl(cover)} alt={cat.name} className="w-full h-full object-cover" />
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
                        {cat.brand || CATEGORY_SHORT_MAP[cat.category]}
                      </div>
                      <h3
                        className={`font-bold text-[var(--ink)] mt-0.5 ${
                          isCompact3
                            ? 'text-[11px] sm:text-[15px] truncate sm:whitespace-normal sm:line-clamp-2'
                            : 'text-sm sm:text-[15px] line-clamp-2'
                        }`}
                      >
                        {cat.name}
                      </h3>
                    </div>

                    <div
                      className={`border-t border-dotted border-[var(--gold)] flex items-center justify-center flex-wrap ${
                        isCompact3
                          ? 'pt-1 sm:pt-2 gap-x-1 sm:gap-x-2 text-[10px] sm:text-xs'
                          : 'pt-2 gap-x-2 text-xs'
                      }`}
                    >
                      <span className="text-[var(--ink-muted)]">{CATEGORY_SHORT_MAP[cat.category]}</span>
                      {cat.reference_price !== null && (
                        <>
                          <span className="text-[var(--gold)]">✦</span>
                          <span className="font-bold text-[var(--accent-hover)] tabular-nums">
                            ¥{cat.reference_price}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && hasMore && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => loadCatalog(page + 1, true)}
              className="btn-soft px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60 tabular-nums"
            >
              {loadingMore ? '加载中...' : `加载更多（已显示 ${items.length} / ${total}）`}
            </button>
          </div>
        )}
      </div>

      {/* Catalog Detail Modal */}
      <AnimatePresence>
        {selected && (
          <MotionSheetModal
            onClose={() => setSelected(null)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="glass-sheet w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/78 flex flex-col overflow-hidden relative"
            ariaLabel={selected.name}
          >
            {(dragControls) => (
              <>
                <CornerFlourishes />
                <div
                  className="bg-[rgba(255,246,248,0.78)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--ink-muted)]">
                  图鉴档案 · {selected.creator_nickname} 共享
                </span>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer z-20"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {(() => {
                const detailImages =
                  selected.images.length > 0
                    ? selected.images
                    : ['/demo-assets/strawberry-jsk.svg'];
                const safeIdx = Math.min(selectedPhotoIdx, detailImages.length - 1);
                return (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setLightbox({ images: detailImages, index: safeIdx })}
                      title="点击放大查看"
                      className="block w-full aspect-square max-w-[280px] mx-auto rounded-t-[96px] rounded-b-[20px] overflow-hidden border-2 border-[var(--border-lace)] bg-[var(--bg-cream)] cursor-zoom-in"
                    >
                      <img
                        src={assetUrl(detailImages[safeIdx])}
                        alt={selected.name}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    {detailImages.length > 1 && (
                      <div className="flex items-center justify-center gap-2 overflow-x-auto pb-0.5">
                        {detailImages.map((imgUrl, idx) => (
                          <button
                            key={`${imgUrl}-${idx}`}
                            type="button"
                            onClick={() => setSelectedPhotoIdx(idx)}
                            className={`w-12 h-12 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                              safeIdx === idx
                                ? 'border-[var(--accent)]'
                                : 'border-transparent opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img src={assetUrl(imgUrl)} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="text-center space-y-1">
                <h2 className="font-display text-2xl font-bold">{selected.name}</h2>
                <p className="text-sm text-[var(--ink-muted)]">
                  {selected.brand || '独立收藏'} · {CATEGORY_LABEL_MAP[selected.category] || selected.category}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 p-3.5 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-center text-xs">
                <div>
                  <div className="text-[var(--ink-muted)]">色系</div>
                  <div className="font-semibold mt-0.5 flex items-center justify-center gap-1">
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-[var(--gold)]"
                      style={{ backgroundColor: COLOR_HEX_MAP[selected.color] || '#F6B5C8' }}
                    />
                    {selected.color || '未填'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">参考价</div>
                  <div className="font-bold text-[var(--accent-hover)] tabular-nums mt-0.5">
                    {selected.reference_price !== null ? `¥${selected.reference_price}` : '未填'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">已被选用</div>
                  <div className="font-semibold tabular-nums mt-0.5">{selected.usage_count} 次</div>
                </div>
              </div>

              {selected.notes && (
                <p className="text-sm text-[var(--ink-muted)] bg-[#FFFDFC] p-3.5 rounded-2xl border border-[var(--border-lace)]">
                  {selected.notes}
                </p>
              )}

              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPrefillCatalog(selected);
                    setSelected(null);
                  }}
                  className="btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  选用此款记入衣橱
                </button>
                <button
                  type="button"
                  onClick={() => handleAddToWishlist(selected)}
                  className="btn-soft inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4 text-[var(--accent)]" />
                  加入心愿单
                </button>
              </div>

              {isAdmin && (
                <div className="pt-3 border-t border-[var(--border-lace)] flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => openAdminEdit(selected)}
                    className="btn-soft inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    编辑图鉴
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCatalog(selected)}
                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-semibold text-[#B83B5E] border border-[#F3D0DA] hover:bg-[#FFF0F3] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    删除
                  </button>
                </div>
              )}
            </div>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>

      {/* Prefill Wardrobe Modal */}
      <AnimatePresence>
        {prefillCatalog && (
          <ItemFormModal
            initialCatalogItem={prefillCatalog}
            onClose={() => setPrefillCatalog(null)}
            onSaved={() => {
              setPrefillCatalog(null);
              navigate('/');
            }}
          />
        )}
      </AnimatePresence>

      {/* Admin Create/Edit Catalog Modal */}
      <AnimatePresence>
        {showAdminModal && (
          <MotionSheetModal
            onClose={() => setShowAdminModal(false)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="glass-sheet w-full sm:max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/78 flex flex-col overflow-hidden"
            ariaLabel={editingCat ? '编辑图鉴款式' : '新增公共图鉴款式'}
            disableBackdropClose
          >
            {(dragControls) => (
              <>
                <div
                  className="bg-[rgba(255,246,248,0.78)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">
                  {editingCat ? '编辑图鉴款式' : '新增公共图鉴款式'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAdminModal(false)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <form onSubmit={handleSaveCatalog} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-1.5">官图 / 参考图片</label>
                <div className="flex flex-wrap gap-2.5">
                  {catImages.map((url, idx) => (
                    <div
                      key={idx}
                      onClick={() => setLightbox({ images: catImages, index: idx })}
                      title="点击放大查看"
                      className="relative w-18 h-18 rounded-xl overflow-hidden border border-[var(--border-lace)] cursor-zoom-in"
                    >
                      <img src={assetUrl(url)} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCatImages((prev) => prev.filter((_, i) => i !== idx));
                        }}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-white/90 text-[#B83B5E] flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  <label className="w-18 h-18 rounded-xl border-2 border-dashed border-[var(--border-lace)] bg-[var(--surface-soft)] flex flex-col items-center justify-center text-[11px] text-[var(--ink-muted)] cursor-pointer">
                    <ImagePlus className="w-5 h-5 text-[var(--accent)]" />
                    <span>{uploading ? '上传中' : '上传图片'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploading}
                      onChange={(e) => handleUploadCatImage(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-semibold mb-1">款式名称 *</label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="例如：草莓牛奶糖 JSK"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">品牌</label>
                  <AutocompleteInput
                    value={catBrand}
                    onChange={setCatBrand}
                    options={LOLITA_BRANDS}
                    placeholder="点击选择或输入品牌名"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">品类</label>
                  <select
                    value={catCategory}
                    onChange={(e) => setCatCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">主色系</label>
                  <select
                    value={catColor}
                    onChange={(e) => setCatColor(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm bg-white"
                  >
                    {COLOR_SWATCHES.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">风格</label>
                  <select
                    value={catStyle}
                    onChange={(e) => setCatStyle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm bg-white"
                  >
                    {STYLE_TAGS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">发售年份</label>
                  <input
                    type="text"
                    value={catYear}
                    onChange={(e) => setCatYear(e.target.value)}
                    placeholder="例如：2025"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">官方参考价 (¥)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={catPrice}
                    onChange={(e) => setCatPrice(e.target.value)}
                    placeholder="选填"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-semibold mb-1">图鉴简介</label>
                  <textarea
                    rows={2}
                    value={catNotes}
                    onChange={(e) => setCatNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm resize-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdminModal(false)}
                  className="btn-soft px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingCat || uploading}
                  className="btn-primary px-6 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  {savingCat ? '保存中...' : '保存图鉴'}
                </button>
              </div>
            </form>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>

      {/* Admin CSV Batch Import Modal */}
      <AnimatePresence>
        {showCsvModal && (
          <MotionSheetModal
            onClose={() => setShowCsvModal(false)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="glass-sheet w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/78 overflow-hidden"
            ariaLabel="批量导入图鉴 CSV"
            disableBackdropClose
          >
            {(dragControls) => (
              <>
                <div
                  className="bg-[rgba(255,246,248,0.78)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">批量导入图鉴 CSV</h2>
                <button
                  type="button"
                  onClick={() => setShowCsvModal(false)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <form onSubmit={handleImportCsv} className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                <span>列顺序：名称, 品牌, 品类(JSK/OP/SK), 色系, 风格, 年份, 参考价</span>
                <button
                  type="button"
                  onClick={downloadCsvTemplate}
                  className="btn-soft inline-flex items-center gap-1 px-3 py-1 rounded-full font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                  下载 Excel 模板
                </button>
              </div>

              <label className="block px-4 py-3 rounded-2xl border-2 border-dashed border-[var(--border-lace)] bg-[var(--surface-soft)] text-center text-xs font-semibold text-[var(--ink-muted)] cursor-pointer">
                选择本地 .csv 文件导入
                <input type="file" accept=".csv,text/csv" onChange={(e) => handleCsvFile(e.target.files)} className="hidden" />
              </label>

              <textarea
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="也可以直接粘贴 CSV 文本行..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-xs font-mono"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCsvModal(false)}
                  className="btn-soft px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={importingCsv || !csvText.trim()}
                  className="btn-primary px-6 py-2 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {importingCsv ? '导入中...' : '开始导入'}
                </button>
              </div>
            </form>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>

      {/* Lolibrary Link Batch Import Modal */}
      <AnimatePresence>
        {showLoliModal && (
          <MotionSheetModal
            onClose={() => setShowLoliModal(false)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="glass-sheet w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/78 overflow-hidden"
            ariaLabel="导入官网 / 图鉴链接"
            disableBackdropClose
          >
            {(dragControls) => (
              <>
                <div
                  className="bg-[rgba(255,246,248,0.78)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">导入官网 / 图鉴链接</h2>
                <button
                  type="button"
                  onClick={() => setShowLoliModal(false)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <form onSubmit={handleImportLolibraryBatch} className="p-6 space-y-4">
              <div className="space-y-2">
                <p className="text-xs text-[var(--ink-muted)]">
                  每行粘贴 1 条官网或图鉴商品链接（最多 10 条）
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SUPPORTED_IMPORT_STORES.map((s) => (
                    <a
                      key={s.label}
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-soft inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold"
                    >
                      {s.label}
                      <ExternalLink className="w-3 h-3 text-[var(--accent)]" />
                    </a>
                  ))}
                </div>
              </div>

              <textarea
                rows={5}
                value={loliUrlsText}
                onChange={(e) => setLoliUrlsText(e.target.value)}
                placeholder={'https://lolibrary.org/items/angelic-pretty-...\nhttps://www.tokyokawaiilife.jp/fs/lizlisaadmin/all-dresses/...\nhttps://dreamvs.jp/products/...\nhttps://rlab-store.jp/c/ROJITA/...\nhttps://www.acrotokyo.com/c/item/...'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-xs font-mono"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLoliModal(false)}
                  className="btn-soft px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={importingLoli || !loliUrlsText.trim()}
                  className="btn-primary px-6 py-2 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {importingLoli ? '导入中...' : '开始导入'}
                </button>
              </div>
            </form>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {lightbox && (
          <ImageLightbox
            images={lightbox.images}
            initialIndex={lightbox.index}
            onClose={() => setLightbox(null)}
          />
        )}
      </AnimatePresence>
    </Layout>
  );
}
