import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  ArrowUpLeft,
  BookOpen,
  Check,
  ExternalLink,
  ImagePlus,
  Link2,
  Lock,
  Search,
  SearchX,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AiPhotoCropModal } from './AiPhotoCropModal';
import { AutocompleteInput } from './AutocompleteInput';
import { BowMark } from './BowMark';
import { ImageLightbox } from './ImageLightbox';
import { LaceDivider } from './LaceDivider';
import { AiMagicWand } from './MotionEffects';
import { MotionSheetModal } from './MotionOverlay';
import { SmoothHeight } from './SmoothHeight';
import { useAuth } from '../context/AuthContext';
import { useMotion } from '../context/MotionContext';
import { IOS_PANEL_FADE, IOS_SPRING_PILL } from '../lib/motion';
import {
  api,
  ApiError,
  type AiIdentifyCandidate,
  type AiIdentifyFailure,
  type AiIdentifySuccess,
  type AiStatus,
  type CatalogItem,
  type WardrobeItem,
} from '../lib/api';
import { assetUrl } from '../lib/config';
import {
  CATEGORIES,
  CATEGORY_SHORT_MAP,
  COLOR_SWATCHES,
  LOLITA_BRANDS,
  PURCHASE_CHANNELS,
  STATUS_OPTIONS,
  STYLE_TAGS,
  SUPPORTED_IMPORT_STORES,
} from '../lib/constants';
import { compressImageFile } from '../lib/imageCompress';

interface ItemFormModalProps {
  initialItem?: WardrobeItem | null;
  initialCatalogItem?: CatalogItem | null;
  onClose: () => void;
  onSaved: (item: WardrobeItem) => void;
}

type EntryMode = 'manual' | 'catalog' | 'link' | 'ai';

const AI_PROGRESS_MAX = 95;

function estimateAiProgress(elapsedMs: number): number {
  return Math.min(
    AI_PROGRESS_MAX,
    Math.round(AI_PROGRESS_MAX * (1 - Math.exp(-Math.max(0, elapsedMs) / 3800))),
  );
}

function getAiOfficialImages(res: AiIdentifySuccess, userImgs: string[]): string[] {
  const userSet = new Set(userImgs);
  const official = (res.officialMatch?.images || []).filter((u) => u && !userSet.has(u));
  if (official.length > 0) return official;

  const firstCandImg = res.candidates?.find((c) => c.image && !userSet.has(c.image))?.image;
  if (firstCandImg) return [firstCandImg];

  const catalogImgs = (res.matchedCatalog?.[0]?.images || [])
    .filter((u) => u && !userSet.has(u))
    .slice(0, 2);
  if (catalogImgs.length > 0) return catalogImgs;

  return [];
}

export function ItemFormModal({
  initialItem,
  initialCatalogItem = null,
  onClose,
  onSaved,
}: ItemFormModalProps) {
  const { user, setUser } = useAuth();
  const { motionOn } = useMotion();
  const topSectionRef = useRef<HTMLDivElement | null>(null);
  const isEdit = Boolean(initialItem);
  const [entryMode, setEntryMode] = useState<EntryMode>('manual');

  const [name, setName] = useState(initialItem?.name || initialCatalogItem?.name || '');
  const [brand, setBrand] = useState(initialItem?.brand || initialCatalogItem?.brand || '');
  const [category, setCategory] = useState(
    initialItem?.category || initialCatalogItem?.category || 'JSK',
  );
  const [status, setStatus] = useState<WardrobeItem['status']>(initialItem?.status || 'owned');
  const [color, setColor] = useState(initialItem?.color || initialCatalogItem?.color || '樱花粉');
  const [size, setSize] = useState(initialItem?.size || '');
  const [styleTag, setStyleTag] = useState(
    initialItem?.style_tag || initialCatalogItem?.style_tag || '甜系',
  );
  const [channel, setChannel] = useState(initialItem?.channel || '');
  const [depositPrice, setDepositPrice] = useState(
    initialItem?.deposit_price !== null && initialItem?.deposit_price !== undefined
      ? String(initialItem.deposit_price)
      : '',
  );
  const [balancePrice, setBalancePrice] = useState(
    initialItem?.balance_price !== null && initialItem?.balance_price !== undefined
      ? String(initialItem.balance_price)
      : '',
  );
  const [totalPrice, setTotalPrice] = useState(
    initialItem?.total_price !== null && initialItem?.total_price !== undefined
      ? String(initialItem.total_price)
      : initialCatalogItem?.reference_price !== null &&
          initialCatalogItem?.reference_price !== undefined
        ? String(initialCatalogItem.reference_price)
        : '',
  );
  const [balanceDueDate, setBalanceDueDate] = useState(initialItem?.balance_due_date || '');
  const [purchaseDate, setPurchaseDate] = useState(initialItem?.purchase_date || '');
  const [expectedShipDate, setExpectedShipDate] = useState(initialItem?.expected_ship_date || '');
  const [images, setImages] = useState<string[]>(
    initialItem?.images || initialCatalogItem?.images || [],
  );
  const [notes, setNotes] = useState(initialItem?.notes || '');
  const [isPrivate, setIsPrivate] = useState(initialItem?.is_private || false);

  const [catalogItemId, setCatalogItemId] = useState<number | null>(initialCatalogItem?.id ?? null);
  const [appliedCatalogName, setAppliedCatalogName] = useState(initialCatalogItem?.name || '');
  const [contributeToCatalog, setContributeToCatalog] = useState(false);

  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogList, setCatalogList] = useState<CatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [loliUrl, setLoliUrl] = useState('');
  const [importingLoli, setImportingLoli] = useState(false);

  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [loadingAiStatus, setLoadingAiStatus] = useState(false);
  const [aiQuery, setAiQuery] = useState('');
  const [aiImageUrls, setAiImageUrls] = useState<string[]>([]);
  const [uploadingAiSlot, setUploadingAiSlot] = useState<number | null>(null);
  const [identifyingAi, setIdentifyingAi] = useState(false);
  const [aiFeedback, setAiFeedback] = useState('');
  const [refiningAi, setRefiningAi] = useState(false);
  const [aiProgress, setAiProgress] = useState(0);
  const [aiResponse, setAiResponse] = useState<AiIdentifySuccess | null>(null);
  const [aiImageSource, setAiImageSource] = useState<'user' | 'official'>('user');
  const [aiFailure, setAiFailure] = useState<string | null>(null);
  const [aiFailureCandidates, setAiFailureCandidates] = useState<AiIdentifyCandidate[]>([]);
  const [aiCropPending, setAiCropPending] = useState<{ slotIdx: number; file: File } | null>(null);
  const [aiRefine, setAiRefine] = useState<{ token: string; freeRetriesLeft: number } | null>(null);

  const aiOfficialImages = aiResponse ? getAiOfficialImages(aiResponse, aiImageUrls) : [];
  const canChooseAiImage = aiImageUrls.length > 0 && aiOfficialImages.length > 0;
  const activeAiPreviewImages = aiResponse
    ? canChooseAiImage
      ? aiImageSource === 'official'
        ? aiOfficialImages
        : aiImageUrls
      : aiResponse.result.images.length > 0
        ? aiResponse.result.images
        : aiOfficialImages
    : [];

  useEffect(() => {
    if (!identifyingAi && !refiningAi) {
      setAiProgress(0);
      return;
    }
    const startedAt = Date.now();
    setAiProgress(1);
    const timer = window.setInterval(() => {
      setAiProgress(Math.max(1, estimateAiProgress(Date.now() - startedAt)));
    }, 120);
    return () => window.clearInterval(timer);
  }, [identifyingAi, refiningAi]);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  useEffect(() => {
    if (entryMode !== 'ai') return;
    let cancelled = false;
    setLoadingAiStatus(true);
    api
      .getAiStatus()
      .then((res) => {
        if (!cancelled) setAiStatus(res);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingAiStatus(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entryMode]);

  useEffect(() => {
    if (entryMode !== 'catalog') return;
    let cancelled = false;
    setLoadingCatalog(true);
    api
      .listCatalog({ q: catalogQuery })
      .then((res) => {
        if (!cancelled) setCatalogList(res.items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entryMode, catalogQuery]);

  const applyCatalogItem = (cat: CatalogItem, respectAiImageSource = false) => {
    setName(cat.name);
    setBrand(cat.brand);
    setCategory(cat.category);
    if (cat.color) setColor(cat.color);
    if (cat.style_tag) setStyleTag(cat.style_tag);
    if (cat.reference_price !== null && totalPrice === '') {
      setTotalPrice(String(cat.reference_price));
    }
    if (respectAiImageSource && aiImageSource === 'user' && aiImageUrls.length > 0) {
      setImages((prev) =>
        Array.from(new Set([...aiImageUrls, ...prev.filter((u) => !cat.images.includes(u))])).slice(
          0,
          12,
        ),
      );
    } else if (cat.images.length > 0) {
      setImages((prev) => {
        const merged = [...cat.images, ...prev.filter((u) => !cat.images.includes(u))];
        return merged.slice(0, 12);
      });
    }
    setCatalogItemId(cat.id);
    setAppliedCatalogName(cat.name);
    setContributeToCatalog(false);
    setEntryMode('manual');
  };

  const handleImportLolibrary = async (e: FormEvent) => {
    e.preventDefault();
    if (!loliUrl.trim()) return;
    setImportingLoli(true);
    setError('');
    try {
      const res = await api.importLolibraryUrls([loliUrl.trim()], true);
      if (res.imported[0]?.item) {
        applyCatalogItem(res.imported[0].item);
        setLoliUrl('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lolibrary 链接解析失败');
    } finally {
      setImportingLoli(false);
    }
  };

  const uploadAiPhotoFile = async (slotIdx: number, rawFile: File) => {
    setUploadingAiSlot(slotIdx);
    setError('');
    try {
      const compressed = await compressImageFile(rawFile);
      const urls = await api.uploadFiles([compressed]);
      if (urls[0]) {
        setAiImageUrls((prev) => {
          const next = [...prev];
          if (slotIdx < next.length) next[slotIdx] = urls[0];
          else next.push(urls[0]);
          return Array.from(new Set(next)).slice(0, 2);
        });
      }
      setAiCropPending(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传图片失败');
    } finally {
      setUploadingAiSlot(null);
    }
  };

  const handleUploadAiPhoto = (slotIdx: number, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setAiCropPending({ slotIdx, file: fileList[0] });
  };

  const removeAiPhoto = (slotIdx: number) => {
    setAiImageUrls((prev) => prev.filter((_, i) => i !== slotIdx));
  };

  const syncAiBows = (bows: number) => {
    setAiStatus((prev) => (prev ? { ...prev, user_bows: bows } : prev));
    if (user && user.bows !== bows) {
      setUser({ ...user, bows });
    }
  };

  const handleAiUnrecognized = (failure: AiIdentifyFailure) => {
    // 没认出时不覆盖表单里已填写的内容，仅可选展示未扣费的相似候选参考
    setAiResponse(null);
    setAiFailure(failure.error || '搜索失败：未能确认具体款式，本次未消耗蝴蝶结。');
    setAiFailureCandidates(Array.isArray(failure.similarCandidates) ? failure.similarCandidates : []);
    setAiRefine(
      failure.refineToken
        ? { token: failure.refineToken, freeRetriesLeft: failure.freeRetriesLeft ?? 0 }
        : null,
    );
    syncAiBows(failure.bows);
  };

  const isUnrecognizedError = (err: unknown): err is ApiError & { data: AiIdentifyFailure } =>
    err instanceof ApiError && err.code === 'AI_NOT_RECOGNIZED';

  const handleIdentifyAi = async (e: FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim() && aiImageUrls.length === 0) {
      setError('请上传裙子照片或输入款式名称');
      return;
    }
    setIdentifyingAi(true);
    setError('');
    setAiFailure(null);
    setAiFailureCandidates([]);
    setAiResponse(null);
    setAiRefine(null);
    try {
      const res = await api.identifyDressWithAi({
        query: aiQuery.trim() || undefined,
        imageUrls: aiImageUrls.length > 0 ? aiImageUrls : undefined,
      });
      setAiResponse(res);
      setAiImageSource(aiImageUrls.length > 0 ? 'user' : 'official');
      setAiFailure(null);
      setAiFailureCandidates([]);
      setAiRefine(
        res.refineToken
          ? { token: res.refineToken, freeRetriesLeft: res.freeRetriesLeft ?? 0 }
          : null,
      );
      setAiFeedback('');
      syncAiBows(res.bows);
    } catch (err) {
      if (isUnrecognizedError(err)) {
        handleAiUnrecognized(err.data);
      } else {
        setError(err instanceof Error ? err.message : 'AI 识别失败');
      }
    } finally {
      setIdentifyingAi(false);
    }
  };

  const handleRefineAi = async (e: FormEvent) => {
    e.preventDefault();
    if (!aiRefine || !aiFeedback.trim()) return;
    setRefiningAi(true);
    setError('');
    setAiFailure(null);
    setAiFailureCandidates([]);
    try {
      const res = await api.identifyDressWithAi({
        query: aiQuery.trim() || undefined,
        imageUrls: aiImageUrls.length > 0 ? aiImageUrls : undefined,
        refineToken: aiRefine.token,
        feedback: aiFeedback.trim(),
      });
      setAiResponse(res);
      setAiImageSource(aiImageUrls.length > 0 ? 'user' : 'official');
      setAiFailure(null);
      setAiFailureCandidates([]);
      setAiRefine(
        res.refineToken
          ? { token: res.refineToken, freeRetriesLeft: res.freeRetriesLeft ?? 0 }
          : null,
      );
      setAiFeedback('');
      syncAiBows(res.bows);
    } catch (err) {
      if (isUnrecognizedError(err)) {
        handleAiUnrecognized(err.data);
      } else {
        setError(err instanceof Error ? err.message : '重搜失败');
      }
    } finally {
      setRefiningAi(false);
    }
  };

  const applyAiResult = (overrideSource?: 'user' | 'official') => {
    if (!aiResponse) return;
    const r = aiResponse.result;
    setName(r.name);
    setBrand(r.brand);
    setCategory(r.category);
    if (r.color) setColor(r.color);
    if (r.style_tag) setStyleTag(r.style_tag);
    if (r.reference_price !== null && r.reference_price !== undefined && totalPrice === '') {
      setTotalPrice(String(r.reference_price));
    }
    const source = overrideSource ?? aiImageSource;
    const officialImgs = getAiOfficialImages(aiResponse, aiImageUrls);
    const chosenImgs =
      source === 'official' && officialImgs.length > 0
        ? officialImgs
        : aiImageUrls.length > 0
          ? aiImageUrls
          : r.images;
    const excludedImgs = source === 'official' ? aiImageUrls : officialImgs;
    if (chosenImgs.length > 0) {
      setImages((prev) =>
        Array.from(new Set([...chosenImgs, ...prev.filter((u) => !excludedImgs.includes(u))])).slice(
          0,
          12,
        ),
      );
    }
    setCatalogItemId(null);
    setAppliedCatalogName('');
    setEntryMode('manual');
  };

  const applyAiCandidate = (cand: AiIdentifyCandidate) => {
    setName(cand.name);
    if (cand.brand) setBrand(cand.brand);
    if (cand.category) setCategory(cand.category);
    if (cand.color) setColor(cand.color);
    if (cand.style_tag) setStyleTag(cand.style_tag);
    if (cand.reference_price !== null && cand.reference_price !== undefined && totalPrice === '') {
      setTotalPrice(String(cand.reference_price));
    }
    let chosenImgs: string[] = [];
    let excludedImgs: string[] = [];
    if (aiImageSource === 'official' && cand.image) {
      chosenImgs = [cand.image];
      excludedImgs = aiImageUrls;
    } else if (aiImageSource === 'user' && aiImageUrls.length > 0) {
      chosenImgs = [...aiImageUrls];
      excludedImgs = cand.image ? [cand.image] : [];
    } else {
      chosenImgs = [cand.image, ...aiImageUrls].filter(Boolean);
      excludedImgs = [];
    }
    if (chosenImgs.length > 0) {
      setImages((prev) =>
        Array.from(new Set([...chosenImgs, ...prev.filter((u) => !excludedImgs.includes(u))])).slice(
          0,
          12,
        ),
      );
    }
    setCatalogItemId(cand.catalogId ?? null);
    setAppliedCatalogName(cand.catalogId ? cand.name : '');
    setContributeToCatalog(false);
    setEntryMode('manual');
  };

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setError('');
    try {
      const compressed = await Promise.all(Array.from(fileList).slice(0, 6).map((f) => compressImageFile(f)));
      const urls = await api.uploadFiles(compressed);
      setImages((prev) => [...prev, ...urls].slice(0, 12));
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传图片失败');
    } finally {
      setUploading(false);
    }
  };

  const makeCover = (idx: number) => {
    setImages((prev) => {
      const next = [...prev];
      const [picked] = next.splice(idx, 1);
      return [picked, ...next];
    });
  };

  const removeImage = (idx: number) => {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  };

  const autoCalcTotal = () => {
    const dep = parseFloat(depositPrice) || 0;
    const bal = parseFloat(balancePrice) || 0;
    if (dep > 0 || bal > 0) {
      return String(Math.round((dep + bal) * 100) / 100);
    }
    return totalPrice;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('请填写裙子或单品的名称');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const resolvedTotal =
        totalPrice !== '' ? Number(totalPrice) : autoCalcTotal() !== '' ? Number(autoCalcTotal()) : null;
      const payload = {
        name: name.trim(),
        brand: brand.trim(),
        category,
        status,
        color,
        size: size.trim(),
        style_tag: styleTag,
        channel: channel.trim(),
        deposit_price: depositPrice !== '' ? Number(depositPrice) : null,
        balance_price: balancePrice !== '' ? Number(balancePrice) : null,
        total_price: resolvedTotal,
        balance_due_date: balanceDueDate,
        purchase_date: purchaseDate,
        expected_ship_date: expectedShipDate,
        images,
        notes: notes.trim(),
        is_private: isPrivate,
        catalog_item_id: catalogItemId,
        contribute_to_catalog: !isEdit && !isPrivate && !catalogItemId ? contributeToCatalog : false,
      };

      const res = isEdit
        ? await api.updateItem(initialItem!.id, payload)
        : await api.createItem(payload);
      onSaved(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const renderAiRefineForm = () => (
    <form
      onSubmit={handleRefineAi}
      className="pt-2.5 border-t border-[var(--border-lace)]/70 flex items-center gap-2"
    >
      <input
        type="text"
        value={aiFeedback}
        onChange={(e) => setAiFeedback(e.target.value)}
        placeholder="认错了？补充线索重搜（如：是国牌仲夏物语）"
        disabled={refiningAi || identifyingAi}
        className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-[var(--border-lace)] bg-[var(--surface-soft)] text-xs focus:outline-none focus:border-[var(--accent)]"
      />
      <button
        type="submit"
        disabled={refiningAi || identifyingAi || !aiFeedback.trim()}
        className="btn-soft px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
      >
        {refiningAi
          ? '重搜中...'
          : (aiRefine?.freeRetriesLeft ?? 0) > 0
            ? '免费重搜 1 次'
            : aiStatus?.is_admin_exempt || aiStatus?.bow_cost === 0
              ? '补充重搜'
              : `重搜 (${aiStatus?.bow_cost ?? 1})`}
      </button>
    </form>
  );

  return (
    <MotionSheetModal
      onClose={onClose}
      zIndexClass="z-50"
      backdropClassName="bg-[#3D242C]/35 md:backdrop-blur-[2px]"
      panelClassName="glass-sheet w-full sm:max-w-2xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/78 flex flex-col overflow-hidden"
      ariaLabel={isEdit ? '编辑衣橱单品' : '记入新单品'}
      disableBackdropClose
    >
      {(dragControls) => (
        <>
          <div ref={topSectionRef} className="shrink-0">
            <div
              className="bg-[rgba(255,246,248,0.78)] touch-none sm:touch-auto"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                dragControls.start(e);
              }}
            >
              <div className="sm:hidden pt-2 flex justify-center">
                <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
              </div>
              <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-[var(--ink)]">
                  {isEdit ? '编辑单品' : '新增单品'}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center text-[var(--ink-muted)] cursor-pointer"
                  aria-label="关闭"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            {/* 4-mode segmented switcher pinned below header */}
            {!isEdit && (
              <div className="px-5 sm:px-6 pt-3 pb-2 bg-[rgba(255,252,253,0.92)]">
                <div className="grid grid-cols-4 p-1 rounded-full bg-[var(--surface-blush)] border border-[var(--border-lace)]">
                  {(
                    [
                      ['manual', '手动录入'],
                      ['catalog', '图鉴选款'],
                      ['link', '链接导入'],
                      ['ai', 'AI 识别'],
                    ] as const
                  ).map(([mode, label]) => {
                    const active = entryMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setError('');
                          setEntryMode(mode);
                        }}
                        className={`relative py-2 px-1 rounded-full text-[11px] sm:text-sm font-semibold cursor-pointer transition-colors duration-[260ms] ease-[var(--ease-ios)] truncate ${
                          active ? 'text-[var(--accent-hover)]' : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {active && (
                          <m.span
                            layoutId="item-form-mode-pill"
                            transition={IOS_SPRING_PILL}
                            className="absolute inset-0 rounded-full bg-white shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <SmoothHeight
            scrollable
            reservedElementRef={topSectionRef}
            scrollResetKey={isEdit ? 'edit' : entryMode}
            innerClassName="px-5 sm:px-6 pt-3 pb-5 sm:pb-6 space-y-4"
          >
            {error && (
              <div className="px-4 py-2.5 rounded-xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
                {error}
              </div>
            )}

            <m.div
              key={isEdit ? 'edit' : entryMode}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: IOS_PANEL_FADE }}
              className="space-y-4"
            >
            {/* Mode: Catalog Picker */}
          {!isEdit && entryMode === 'catalog' && (
            <div className="space-y-3 py-1">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                  placeholder="搜款式名称或品牌，例如：草莓 / Angelic Pretty"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-full border border-[var(--border-lace)] bg-[var(--surface-soft)] focus:bg-white text-sm focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {loadingCatalog ? (
                <div className="py-10 text-center text-sm text-[var(--ink-muted)]">加载中...</div>
              ) : catalogList.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm text-[var(--ink-muted)]">暂无匹配款式</p>
                  <button
                    type="button"
                    onClick={() => setEntryMode('manual')}
                    className="btn-soft px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                  >
                    回到手动录入
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[55dvh] overflow-y-auto pr-0.5">
                  {catalogList.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => applyCatalogItem(cat)}
                      className="p-2 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] hover:border-[var(--accent)] text-left cursor-pointer transition-colors space-y-1.5"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-white border border-[var(--border-lace)]">
                        <img
                          src={assetUrl(cat.images[0] || '/demo-assets/strawberry-jsk.svg')}
                          alt={cat.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate">
                        {cat.brand || cat.category}
                      </div>
                      <div className="text-xs font-bold text-[var(--ink)] truncate">{cat.name}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Mode: Official Store / Lolibrary URL Importer */}
          {!isEdit && entryMode === 'link' && (
            <form onSubmit={handleImportLolibrary} className="space-y-4 py-2">
              <div className="p-4 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Link2 className="w-4 h-4 text-[var(--accent)]" />
                  <span>官网 / 图鉴链接</span>
                </div>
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
                <input
                  type="url"
                  required
                  value={loliUrl}
                  onChange={(e) => setLoliUrl(e.target.value)}
                  placeholder="粘贴 Lolibrary / Liz Lisa / 梦展望 / ROJITA / MA*RS / GALFY / KRY / DimMoire / Amilige / REFLEM 商品链接"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEntryMode('manual')}
                  className="btn-soft px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                >
                  返回表单
                </button>
                <button
                  type="submit"
                  disabled={importingLoli || !loliUrl.trim()}
                  className="btn-primary px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {importingLoli ? '解析中...' : '解析导入'}
                </button>
              </div>
            </form>
          )}

          {/* Mode: AI Identify */}
          {!isEdit && entryMode === 'ai' && (
            <div className="space-y-4 py-1">
              {loadingAiStatus && !aiStatus ? (
                <div className="h-36 rounded-2xl bg-[var(--surface-soft)] animate-pulse" />
              ) : aiStatus && !aiStatus.enabled ? (
                <div className="p-6 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-center space-y-3">
                  <Sparkles className="w-6 h-6 text-[var(--accent)] mx-auto" />
                  <div className="text-sm font-semibold text-[var(--ink)]">AI 识别暂未开启</div>
                  {user?.role === 'admin' && (
                    <Link
                      to="/me/ai-settings"
                      onClick={onClose}
                      className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold"
                    >
                      前往配置 AI 接口
                    </Link>
                  )}
                </div>
              ) : (
                <>
                  <form onSubmit={handleIdentifyAi} className="p-4 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
                        <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                        <span>AI 识别</span>
                      </div>
                      {aiStatus && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[var(--border-lace)] text-xs font-semibold text-[var(--accent-hover)] tabular-nums">
                          <BowMark className="w-3.5 h-3.5" />
                          {aiStatus.is_admin_exempt
                            ? '管理员免扣'
                            : aiStatus.bow_cost === 0
                              ? '限时免费'
                              : `消耗 ${aiStatus.bow_cost} 蝴蝶结 · 余额 ${aiStatus.user_bows}`}
                        </span>
                      )}
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center gap-2.5">
                        {[
                          { idx: 0, label: '正面图' },
                          { idx: 1, label: '领标/细节' },
                        ].map(({ idx, label }) => {
                          const imgUrl = aiImageUrls[idx];
                          return imgUrl ? (
                            <div
                              key={idx}
                              onClick={() => setLightbox({ images: aiImageUrls, index: idx })}
                              title="点击放大查看"
                              className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border border-[var(--border-lace)] bg-white shrink-0 cursor-zoom-in"
                            >
                              <img src={assetUrl(imgUrl)} alt={label} className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeAiPhoto(idx);
                                }}
                                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-white/90 text-[#B83B5E] flex items-center justify-center shadow-xs cursor-pointer"
                                aria-label={`移除${label}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <label
                              key={idx}
                              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 border-dashed border-[var(--border-lace)] hover:border-[var(--accent)] bg-white flex flex-col items-center justify-center gap-0.5 text-[11px] text-[var(--ink-muted)] cursor-pointer shrink-0 transition-colors"
                            >
                              <ImagePlus className="w-4 h-4 text-[var(--accent)]" />
                              <span>{uploadingAiSlot === idx ? '上传中' : label}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                disabled={uploadingAiSlot !== null || identifyingAi || refiningAi}
                                onChange={(e) => {
                                  handleUploadAiPhoto(idx, e.target.files);
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                          );
                        })}

                        <div className="flex-1 min-w-0 space-y-2">
                          <input
                            type="text"
                            value={aiQuery}
                            onChange={(e) => setAiQuery(e.target.value)}
                            placeholder="名称/品牌线索（可留空直接识图）"
                            disabled={identifyingAi || refiningAi}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm focus:outline-none focus:border-[var(--accent)]"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {aiStatus && !aiStatus.is_admin_exempt && aiStatus.bow_cost > 0 && aiStatus.user_bows < aiStatus.bow_cost ? (
                              <Link
                                to="/me/invites"
                                onClick={onClose}
                                className="text-xs font-semibold text-[#B83B5E] hover:underline"
                              >
                                蝴蝶结不足，去获取 →
                              </Link>
                            ) : (
                              <span />
                            )}

                            <button
                              type="submit"
                              disabled={
                                identifyingAi ||
                                refiningAi ||
                                uploadingAiSlot !== null ||
                                (!aiQuery.trim() && aiImageUrls.length === 0) ||
                                Boolean(
                                  aiStatus &&
                                    !aiStatus.is_admin_exempt &&
                                    aiStatus.bow_cost > 0 &&
                                    aiStatus.user_bows < aiStatus.bow_cost,
                                )
                              }
                              className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
                            >
                              <Sparkles
                                className={`w-3.5 h-3.5 ${
                                  (identifyingAi || refiningAi) && motionOn ? 'ai-magic-twinkle' : ''
                                }`}
                              />
                              {identifyingAi ? '搜索中...' : '开始识别'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </form>

                  {(identifyingAi || refiningAi) && (
                    <div
                      className={`px-4 py-3.5 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] space-y-2.5 ${
                        motionOn ? 'ai-magic-panel' : ''
                      }`}
                      role="progressbar"
                      aria-label="AI 搜索进度"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={aiProgress}
                      aria-valuetext={`${aiProgress}%`}
                    >
                      <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-[var(--accent-hover)]">
                        {motionOn ? (
                          <AiMagicWand />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse shrink-0" />
                        )}
                        <span className="flex-1 min-w-0">兔子先生正在全力搜索中...</span>
                        <span className="w-10 text-right tabular-nums text-sm font-bold text-[var(--accent)] shrink-0">
                          {aiProgress}%
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-white/85 border border-[var(--border-lace)] overflow-hidden">
                        <div
                          className="ai-progress-fill h-full rounded-full"
                          style={{ width: `${aiProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {aiFailure && (
                    <div
                      role="alert"
                      className="p-4 rounded-2xl bg-[#FFF7F3] border border-[#F3C6C6] space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <span className="w-9 h-9 rounded-full bg-[#FFE9EC] text-[#B83B5E] flex items-center justify-center shrink-0">
                          <SearchX className="w-5 h-5" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="font-display text-lg font-bold text-[#B83B5E]">搜索失败</h3>
                          <p className="text-xs sm:text-sm text-[var(--ink)] leading-relaxed">
                            {aiFailure}
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                            已填写的表单内容没有改动。
                            {(aiRefine?.freeRetriesLeft ?? 0) > 0
                              ? `免费重搜机会仍保留 ${aiRefine?.freeRetriesLeft} 次。`
                              : ''}
                          </p>
                        </div>
                      </div>
                      {aiFailureCandidates.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                            <span className="font-semibold">可能相似款（仅供参考 · 未扣蝴蝶结）</span>
                            {aiImageUrls.length > 0 && (
                              <div className="inline-flex items-center p-0.5 rounded-full bg-white border border-[var(--border-lace)]">
                                <button
                                  type="button"
                                  onClick={() => setAiImageSource('user')}
                                  className={`px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition-colors ${
                                    aiImageSource === 'user'
                                      ? 'bg-[var(--surface-blush)] text-[var(--accent-hover)] font-semibold'
                                      : 'text-[var(--ink-muted)]'
                                  }`}
                                >
                                  用我的图
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setAiImageSource('official')}
                                  className={`px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition-colors ${
                                    aiImageSource === 'official'
                                      ? 'bg-[var(--surface-blush)] text-[var(--accent-hover)] font-semibold'
                                      : 'text-[var(--ink-muted)]'
                                  }`}
                                >
                                  用候选图
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {aiFailureCandidates.map((cand) => (
                              <div
                                key={cand.id}
                                className="flex items-center gap-2.5 p-2 rounded-2xl bg-white border border-[var(--border-lace)] hover:border-[var(--accent)] transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => applyAiCandidate(cand)}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-[var(--surface-soft)] border border-[var(--border-lace)] shrink-0">
                                    <img
                                      src={assetUrl(cand.image || '/demo-assets/strawberry-jsk.svg')}
                                      alt={cand.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)] text-[var(--ink-muted)] inline-block max-w-full truncate">
                                      {cand.sourceLabel}
                                    </span>
                                    <div className="text-xs font-bold text-[var(--ink)] truncate">
                                      {cand.name}
                                    </div>
                                  </div>
                                </button>
                                {cand.url && (
                                  <a
                                    href={cand.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-7 h-7 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)] flex items-center justify-center text-[var(--accent)] shrink-0"
                                    aria-label="查看商品页"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {aiRefine && renderAiRefineForm()}
                    </div>
                  )}

                  {aiResponse && (
                    <div className="space-y-3">
                      <div className="p-4 rounded-2xl bg-white border-2 border-[var(--gold)]/70 space-y-3">
                        <div className="flex items-start gap-3.5">
                          <div
                            onClick={() => {
                              if (activeAiPreviewImages.length > 0) {
                                setLightbox({ images: activeAiPreviewImages, index: 0 });
                              }
                            }}
                            title={activeAiPreviewImages.length > 0 ? '点击放大查看' : undefined}
                            className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-[var(--border-lace)] bg-[var(--surface-soft)] shrink-0 ${
                              activeAiPreviewImages.length > 0 ? 'cursor-zoom-in' : ''
                            }`}
                          >
                            <img
                              src={assetUrl(activeAiPreviewImages[0] || '/demo-assets/strawberry-jsk.svg')}
                              alt={aiResponse.result.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-[var(--ink-muted)] truncate">
                                {aiResponse.result.brand || '未识别品牌'}
                              </span>
                              {aiResponse.result.confidence && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                    aiResponse.result.confidence === 'high'
                                      ? 'bg-[#EEF8F2] text-[#397354]'
                                      : aiResponse.result.confidence === 'low'
                                        ? 'bg-[#FFF5EC] text-[#A85F24]'
                                        : 'bg-[var(--surface-soft)] text-[var(--ink-muted)]'
                                  }`}
                                >
                                  {aiResponse.result.confidence === 'high'
                                    ? '高把握'
                                    : aiResponse.result.confidence === 'low'
                                      ? '建议核对'
                                      : '较匹配'}
                                </span>
                              )}
                            </div>
                            <h3 className="font-bold text-sm sm:text-base text-[var(--ink)] line-clamp-2">
                              {aiResponse.result.name}
                            </h3>
                            <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px]">
                              <span className="px-2 py-0.5 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] font-semibold">
                                {CATEGORY_SHORT_MAP[aiResponse.result.category] || aiResponse.result.category}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)] text-[var(--ink)]">
                                {aiResponse.result.color}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)] text-[var(--ink)]">
                                {aiResponse.result.style_tag}
                              </span>
                              {aiResponse.result.reference_price !== null && (
                                <span className="px-2 py-0.5 rounded-full bg-[#FFF7EC] border border-[var(--gold)]/60 text-[#9B631E] font-semibold tabular-nums">
                                  参考 ¥{aiResponse.result.reference_price}
                                </span>
                              )}
                              {aiResponse.officialMatch && (
                                <a
                                  href={aiResponse.officialMatch.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[var(--border-lace)] text-[var(--accent-hover)] font-semibold hover:border-[var(--accent)]"
                                >
                                  来源：{aiResponse.officialMatch.storeLabel}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        {canChooseAiImage && (
                          <div className="bg-[var(--surface-soft)] border border-[var(--border-lace)] p-1 rounded-2xl grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => setAiImageSource('user')}
                              aria-pressed={aiImageSource === 'user'}
                              className={`flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                                aiImageSource === 'user'
                                  ? 'bg-white border border-[var(--accent)] text-[var(--accent-hover)] shadow-xs font-semibold'
                                  : 'border border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              <img
                                src={assetUrl(aiImageUrls[0])}
                                alt="我的图"
                                className="w-7 h-7 rounded-lg object-cover border border-[var(--border-lace)] shrink-0"
                              />
                              <span>用我的图</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setAiImageSource('official')}
                              aria-pressed={aiImageSource === 'official'}
                              className={`flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                                aiImageSource === 'official'
                                  ? 'bg-white border border-[var(--accent)] text-[var(--accent-hover)] shadow-xs font-semibold'
                                  : 'border border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              <img
                                src={assetUrl(aiOfficialImages[0])}
                                alt="官方图"
                                className="w-7 h-7 rounded-lg object-cover border border-[var(--border-lace)] shrink-0"
                              />
                              <span>用官方图</span>
                            </button>
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setAiResponse(null)}
                            className="btn-soft px-4 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
                          >
                            重新识别
                          </button>
                          <button
                            type="button"
                            onClick={() => applyAiResult()}
                            className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            一键填入表单
                          </button>
                        </div>

                        {aiRefine && renderAiRefineForm()}
                      </div>

                      {aiResponse.candidates && aiResponse.candidates.length > 0 ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                            <span className="font-semibold">
                              {canChooseAiImage ? '备选同款（按上方所选图片填入）' : '备选同款（点卡片直接填入）'}
                            </span>
                            {aiResponse.searchEngineUsed && (
                              <span className="text-[11px]">{aiResponse.searchEngineUsed}</span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {aiResponse.candidates.map((cand) => (
                              <div
                                key={cand.id}
                                className="flex items-center gap-2.5 p-2 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] hover:border-[var(--accent)] transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => applyAiCandidate(cand)}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-white border border-[var(--border-lace)] shrink-0">
                                    <img
                                      src={assetUrl(cand.image || '/demo-assets/strawberry-jsk.svg')}
                                      alt={cand.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                          cand.matchLevel === 'exact'
                                            ? 'bg-[var(--accent)] text-white'
                                            : cand.matchLevel === 'catalog'
                                              ? 'bg-[var(--surface-blush)] text-[var(--accent-hover)]'
                                              : 'bg-white text-[var(--ink-muted)] border border-[var(--border-lace)]'
                                        }`}
                                      >
                                        {cand.matchLevel === 'exact'
                                          ? '高度匹配'
                                          : cand.matchLevel === 'catalog'
                                            ? '公共图鉴'
                                            : '相似款'}
                                      </span>
                                      <span className="text-[11px] text-[var(--ink-muted)] truncate">
                                        {cand.sourceLabel}
                                      </span>
                                    </div>
                                    <div className="text-xs font-bold text-[var(--ink)] truncate">
                                      {cand.name}
                                    </div>
                                  </div>
                                </button>
                                {cand.url && (
                                  <a
                                    href={cand.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-7 h-7 rounded-full bg-white border border-[var(--border-lace)] flex items-center justify-center text-[var(--accent)] shrink-0"
                                    aria-label="查看商品页"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : aiImageUrls.length > 0 && aiResponse.officialMatch?.images?.[0] ? (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-[var(--ink-muted)]">官网参考</div>
                          <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)]">
                            <div className="w-12 h-12 rounded-xl overflow-hidden bg-white border border-[var(--border-lace)] shrink-0">
                              <img
                                src={assetUrl(aiResponse.officialMatch.images[0])}
                                alt={aiResponse.officialMatch.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] text-[var(--ink-muted)] truncate">
                                {aiResponse.officialMatch.storeLabel}
                              </div>
                              <div className="text-xs font-bold text-[var(--ink)] truncate">
                                {aiResponse.officialMatch.name}
                              </div>
                            </div>
                            <a
                              href={aiResponse.officialMatch.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-7 h-7 rounded-full bg-white border border-[var(--border-lace)] flex items-center justify-center text-[var(--accent)] shrink-0"
                              aria-label="查看官网商品页"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => applyAiResult('official')}
                              className="btn-soft px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer shrink-0"
                            >
                              用官图
                            </button>
                          </div>
                        </div>
                      ) : aiResponse.matchedCatalog.length > 0 ? (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-[var(--ink-muted)]">公共图鉴相似款</div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {aiResponse.matchedCatalog.map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => applyCatalogItem(cat, true)}
                                className="flex sm:flex-col items-center sm:items-stretch gap-2.5 p-2 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] hover:border-[var(--accent)] text-left cursor-pointer transition-colors"
                              >
                                <div className="w-12 h-12 sm:w-full sm:aspect-square rounded-xl overflow-hidden bg-white border border-[var(--border-lace)] shrink-0">
                                  <img
                                    src={assetUrl(cat.images[0] || '/demo-assets/strawberry-jsk.svg')}
                                    alt={cat.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] text-[var(--ink-muted)] truncate">
                                    {cat.brand || cat.category}
                                  </div>
                                  <div className="text-xs font-bold text-[var(--ink)] truncate">{cat.name}</div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Mode: Manual Form (and Edit mode) */}
          {(isEdit || entryMode === 'manual') && (
            <form onSubmit={handleSubmit} className="space-y-4">
              {appliedCatalogName && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-full bg-[var(--surface-blush)] border border-[var(--border-lace)] text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-hover)] truncate">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    已套用图鉴：{appliedCatalogName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCatalogItemId(null);
                      setAppliedCatalogName('');
                    }}
                    className="text-[var(--ink-muted)] hover:text-[var(--ink)] shrink-0 cursor-pointer"
                  >
                    清除关联
                  </button>
                </div>
              )}

              {/* Photos */}
              <div>
                <label className="block text-sm font-semibold mb-2">照片图集（第一张为主图）</label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                  {images.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      onClick={() => setLightbox({ images, index: idx })}
                      title="点击放大查看"
                      className="relative aspect-square rounded-2xl overflow-hidden border border-[var(--border-lace)] bg-[var(--bg-cream)] cursor-zoom-in"
                    >
                      <img src={assetUrl(url)} alt={`图片 ${idx + 1}`} className="w-full h-full object-cover" />
                      <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                        {idx > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              makeCover(idx);
                            }}
                            className="px-2 py-0.5 rounded-full bg-white/90 text-[11px] font-semibold text-[var(--ink)] shadow-xs cursor-pointer flex items-center gap-0.5"
                            title="设为主图"
                          >
                            <ArrowUpLeft className="w-3 h-3" />
                            主图
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--accent)] text-white text-[11px] font-semibold">
                            封面
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeImage(idx);
                          }}
                          className="w-6 h-6 rounded-full bg-white/90 text-[#B83B5E] flex items-center justify-center shadow-xs cursor-pointer"
                          aria-label="移除图片"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <label className="aspect-square rounded-2xl border-2 border-dashed border-[var(--border-lace)] hover:border-[var(--accent)] bg-[var(--surface-soft)] flex flex-col items-center justify-center gap-1 text-xs text-[var(--ink-muted)] cursor-pointer transition-colors">
                    <ImagePlus className="w-6 h-6 text-[var(--accent)]" />
                    <span>{uploading ? '上传中...' : '添加图片'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploading}
                      onChange={(e) => handleUpload(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Core info (2-col compact on mobile too!) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-sm font-semibold mb-1">单品名称 *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="例如：草莓鲜奶油蛋糕 JSK"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-sm font-semibold mb-1">品牌 / 店铺</label>
                  <AutocompleteInput
                    value={brand}
                    onChange={setBrand}
                    options={LOLITA_BRANDS}
                    placeholder="选择或输入品牌"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">当前状态</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as WardrobeItem['status'])}
                    className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm bg-white"
                  >
                    {STATUS_OPTIONS.filter((s) => s.value !== 'all').map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">品类 / 型制</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">色系</label>
                  <select
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm bg-white"
                  >
                    {COLOR_SWATCHES.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">风格标签</label>
                  <select
                    value={styleTag}
                    onChange={(e) => setStyleTag(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm bg-white"
                  >
                    {STYLE_TAGS.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">尺码</label>
                  <input
                    type="text"
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    placeholder="均码 / M / 37"
                    className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">入手渠道</label>
                  <AutocompleteInput
                    value={channel}
                    onChange={setChannel}
                    options={PURCHASE_CHANNELS}
                    placeholder="官方预约 / 闲鱼"
                  />
                </div>
              </div>

              {/* Pricing & Dates */}
              <div className="p-4 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] space-y-3.5">
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">定金 (¥)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={depositPrice}
                      onChange={(e) => setDepositPrice(e.target.value)}
                      placeholder="选填"
                      className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-lace)] bg-white text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">尾款 (¥)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={balancePrice}
                      onChange={(e) => setBalancePrice(e.target.value)}
                      placeholder="选填"
                      className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-lace)] bg-white text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
                      {status === 'sold' ? '回血 (¥)' : '总价 (¥)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={totalPrice}
                      onChange={(e) => setTotalPrice(e.target.value)}
                      placeholder={autoCalcTotal() ? `${autoCalcTotal()}` : '选填'}
                      className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-lace)] bg-white text-sm tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">入手 / 下单日期</label>
                    <input
                      type="date"
                      value={purchaseDate}
                      onChange={(e) => setPurchaseDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border-lace)] bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">尾款截止日期</label>
                    <input
                      type="date"
                      value={balanceDueDate}
                      onChange={(e) => setBalanceDueDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border-lace)] bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">预计工期 / 发货</label>
                    <input
                      type="date"
                      value={expectedShipDate}
                      onChange={(e) => setExpectedShipDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border-lace)] bg-white text-sm"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">备注心得</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="选填备注"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm resize-none"
                />
              </div>

              <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-[var(--accent)]" />
                  <div className="text-sm font-semibold">仅自己可见</div>
                </div>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => {
                    setIsPrivate(e.target.checked);
                    if (e.target.checked) setContributeToCatalog(false);
                  }}
                  className="w-5 h-5 accent-[var(--accent)] rounded cursor-pointer"
                />
              </label>

              {!isEdit && !isPrivate && !catalogItemId && (
                <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--surface-blush)] border border-[var(--border-lace)] cursor-pointer">
                  <div className="flex items-center gap-2.5">
                    <BookOpen className="w-4 h-4 text-[var(--accent)]" />
                    <div>
                      <div className="text-sm font-semibold">同步到公共图鉴</div>
                      <div className="text-xs text-[var(--ink-muted)]">不含价格与备注</div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={contributeToCatalog}
                    onChange={(e) => setContributeToCatalog(e.target.checked)}
                    className="w-5 h-5 accent-[var(--accent)] rounded cursor-pointer"
                  />
                </label>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-soft px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="btn-primary px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? '保存中...' : isEdit ? '保存修改' : '放入衣橱'}
                </button>
              </div>
            </form>
          )}
            </m.div>
          </SmoothHeight>

      <AnimatePresence>
        {lightbox && (
          <ImageLightbox
            images={lightbox.images}
            initialIndex={lightbox.index}
            onClose={() => setLightbox(null)}
          />
        )}
      </AnimatePresence>

      <AiPhotoCropModal
        file={aiCropPending?.file ?? null}
        uploading={uploadingAiSlot !== null}
        onCancel={() => {
          if (uploadingAiSlot === null) setAiCropPending(null);
        }}
        onUseOriginal={(origFile) => {
          if (aiCropPending) return uploadAiPhotoFile(aiCropPending.slotIdx, origFile);
        }}
        onConfirm={(croppedFile) => {
          if (aiCropPending) return uploadAiPhotoFile(aiCropPending.slotIdx, croppedFile);
        }}
      />
        </>
      )}
    </MotionSheetModal>
  );
}
