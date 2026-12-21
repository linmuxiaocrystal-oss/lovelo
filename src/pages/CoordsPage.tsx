import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { Calendar, Heart, ImagePlus, Lock, MessageCircleHeart, Plus, Trash2, X } from 'lucide-react';
import { CoordDetailModal } from '../components/CoordDetailModal';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { useFeedback } from '../components/FeedbackProvider';
import { ImageLightbox } from '../components/ImageLightbox';
import { Layout } from '../components/Layout';
import { MotionSheetModal } from '../components/MotionOverlay';
import { useAuth } from '../context/AuthContext';
import { api, type CoordEntry, type WardrobeItem } from '../lib/api';
import { assetUrl } from '../lib/config';
import { compressImageFile } from '../lib/imageCompress';

export function CoordsPage() {
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const [searchParams, setSearchParams] = useSearchParams();
  const [coords, setCoords] = useState<CoordEntry[]>([]);
  const [wardrobeItems, setWardrobeItems] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedCoord, setSelectedCoord] = useState<CoordEntry | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [wornDate, setWornDate] = useState(new Date().toISOString().slice(0, 10));
  const [occasion, setOccasion] = useState('下午茶聚会');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [coordsRes, itemsRes] = await Promise.all([api.listCoords(), api.listItems()]);
      setCoords(coordsRes.coords);
      setWardrobeItems(itemsRes.items.filter((i) => i.status !== 'wishlist'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const rawCoord = searchParams.get('coord');
    if (!rawCoord || loading || coords.length === 0) return;
    const targetId = Number(rawCoord);
    if (!Number.isInteger(targetId)) return;
    const found = coords.find((c) => c.id === targetId);
    if (found) {
      setSelectedCoord(found);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('coord');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loading, coords]);

  const handleToggleLike = async (coord: CoordEntry) => {
    try {
      const res = await api.toggleCoordLike(coord.id);
      const updated = { ...coord, liked_by_me: res.liked, like_count: res.like_count };
      setCoords((prev) => prev.map((c) => (c.id === coord.id ? updated : c)));
      if (selectedCoord?.id === coord.id) setSelectedCoord(updated);
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const toggleItem = (id: number) => {
    setSelectedItemIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const compressed = await Promise.all(Array.from(files).slice(0, 6).map((f) => compressImageFile(f)));
      const urls = await api.uploadFiles(compressed);
      setPhotos((prev) => [...prev, ...urls].slice(0, 9));
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片上传失败');
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('请填写穿搭主题');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.createCoord({
        title: title.trim(),
        worn_date: wornDate,
        occasion: occasion.trim(),
        notes: notes.trim(),
        photos,
        item_ids: selectedItemIds,
        is_private: isPrivate,
      });
      setCoords((prev) => [res.coord, ...prev]);
      setShowCreate(false);
      setTitle('');
      setNotes('');
      setPhotos([]);
      setSelectedItemIds([]);
      setIsPrivate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    const ok = await confirm({
      title: '删除穿搭记录？',
      message: '删除后无法恢复',
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    await api.deleteCoord(id);
    setCoords((prev) => prev.filter((c) => c.id !== id));
    toast('已删除穿搭记录', 'default');
  };

  return (
    <Layout>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
            穿搭日记
          </h1>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="btn-primary inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            记录新穿搭
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="lace-card h-64 animate-pulse bg-[var(--surface-soft)]" />
            ))}
          </div>
        ) : coords.length === 0 ? (
          <div className="lace-card p-10 text-center space-y-3">
            <p className="font-display text-xl font-bold">还没有穿搭记录</p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              添加穿搭
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {coords.map((coord, index) => {
              const cover =
                coord.photos[0] ||
                coord.items[0]?.thumbnail ||
                '/demo-assets/coord-teaparty.svg';
              return (
                <article
                  key={coord.id}
                  className="dollhouse-card card-stagger flex flex-col"
                  style={{ '--stagger-i': Math.min(index, 6) } as CSSProperties}
                >
                  <CornerFlourishes />
                  <div className="grid grid-cols-1 sm:grid-cols-5">
                    <button
                      type="button"
                      onClick={() => {
                        const gallery = coord.photos.length > 0 ? coord.photos : [cover];
                        setLightbox({ images: gallery, index: 0 });
                      }}
                      title="点击放大查看"
                      className="sm:col-span-2 aspect-square bg-[var(--surface-soft)] block w-full overflow-hidden cursor-zoom-in"
                    >
                      <img src={assetUrl(cover)} alt={coord.title} className="w-full h-full object-cover" />
                    </button>
                    <div
                      onClick={() => setSelectedCoord(coord)}
                      className="sm:col-span-3 p-4 sm:p-5 flex flex-col justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-[var(--accent)]" />
                            {coord.worn_date} {coord.occasion ? `· ${coord.occasion}` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            {coord.is_private && <Lock className="w-3.5 h-3.5" />}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(coord.id);
                              }}
                              className="text-[var(--ink-muted)] hover:text-[#B83B5E] cursor-pointer"
                              aria-label="删除穿搭"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <h2 className="font-display text-xl font-bold text-[var(--ink)] mt-1.5">
                          {coord.title}
                        </h2>
                        {coord.notes && (
                          <p className="text-sm text-[var(--ink-muted)] mt-1.5 line-clamp-3 leading-relaxed">
                            {coord.notes}
                          </p>
                        )}
                      </div>

                      <div className="space-y-3">
                        {coord.items.length > 0 && (
                          <div className="pt-3 border-t border-[#F7E7EC]">
                            <div className="text-xs text-[var(--ink-muted)] mb-2">
                              搭配单品（{coord.items.length}）
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {coord.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="flex items-center gap-1.5 pr-2.5 py-0.5 pl-0.5 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)] text-xs"
                                >
                                  <img
                                    src={assetUrl(it.thumbnail || '/demo-assets/strawberry-jsk.svg')}
                                    alt=""
                                    className="w-5 h-5 rounded-full object-cover"
                                  />
                                  <span className="max-w-[110px] truncate">{it.name}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="pt-2 border-t border-dotted border-[var(--gold)]/60 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleLike(coord);
                            }}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                              coord.liked_by_me
                                ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                                : 'bg-[var(--surface-soft)] text-[var(--ink-muted)] border-[var(--border-lace)] hover:bg-[var(--surface-blush)]'
                            }`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${coord.liked_by_me ? 'fill-current' : ''}`} />
                            <span className="tabular-nums">{coord.like_count ?? 0}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCoord(coord);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-white/90 border border-[var(--border-lace)] text-[var(--accent-hover)] hover:bg-[var(--surface-blush)] cursor-pointer transition-colors"
                          >
                            <MessageCircleHeart className="w-3.5 h-3.5" />
                            <span>留言 / 回复</span>
                            <span className="tabular-nums">({coord.comment_count ?? 0})</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Coord Modal */}
      <AnimatePresence>
        {showCreate && (
          <MotionSheetModal
            onClose={() => setShowCreate(false)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/35 md:backdrop-blur-[2px]"
            panelClassName="glass-sheet w-full sm:max-w-2xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl border border-[var(--glass-border)] flex flex-col overflow-hidden"
            ariaLabel="记录新穿搭"
            disableBackdropClose
          >
            {(dragControls) => (
              <>
                <div
                  className="px-6 py-4 border-b border-[var(--border-lace)] bg-[rgba(255,246,248,0.78)] flex items-center justify-between touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <h2 className="font-display text-xl font-bold">记录新穿搭</h2>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

            <form onSubmit={handleCreate} className="p-6 overflow-y-auto space-y-4">
              {error && (
                <div className="px-4 py-2.5 rounded-xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-semibold mb-1">穿搭主题 *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="例如：周末下午茶"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">穿着日期</label>
                  <input
                    type="date"
                    value={wornDate}
                    onChange={(e) => setWornDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">场合</label>
                  <input
                    type="text"
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                    placeholder="茶会 / 漫展 / 日常逛街"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">上身返图 / 平铺搭配图</label>
                <div className="flex flex-wrap gap-2.5">
                  {photos.map((url, idx) => (
                    <div
                      key={idx}
                      onClick={() => setLightbox({ images: photos, index: idx })}
                      title="点击放大查看"
                      className="relative w-20 h-20 rounded-xl overflow-hidden border border-[var(--border-lace)] cursor-zoom-in"
                    >
                      <img src={assetUrl(url)} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPhotos((prev) => prev.filter((_, i) => i !== idx));
                        }}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-white/90 text-[#B83B5E] flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  <label className="w-20 h-20 rounded-xl border-2 border-dashed border-[var(--border-lace)] bg-[var(--surface-soft)] flex flex-col items-center justify-center text-xs text-[var(--ink-muted)] cursor-pointer">
                    <ImagePlus className="w-5 h-5 text-[var(--accent)]" />
                    <span>{uploading ? '上传中' : '传返图'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploading}
                      onChange={(e) => handleUploadPhotos(e.target.files)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">
                  勾选本次穿戴的单品（已选 {selectedItemIds.length} 件）
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-2 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)]">
                  {wardrobeItems.map((it) => {
                    const selected = selectedItemIds.includes(it.id);
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => toggleItem(it.id)}
                        className={`flex items-center gap-2 p-2 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
                          selected
                            ? 'bg-white border-[var(--accent)] text-[var(--accent-hover)] font-semibold shadow-xs'
                            : 'bg-white/70 border-transparent hover:bg-white text-[var(--ink)]'
                        }`}
                      >
                        <img
                          src={assetUrl(it.images[0] || '/demo-assets/strawberry-jsk.svg')}
                          alt=""
                          className="w-8 h-8 rounded-lg object-cover shrink-0"
                        />
                        <span className="truncate">{it.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">搭配笔记</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="选填备注"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm resize-none"
                />
              </div>

              <label className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] cursor-pointer text-sm">
                <span>设为仅自己可见</span>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="btn-soft px-5 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="btn-primary px-6 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  {saving ? '保存中...' : '保存穿搭'}
                </button>
              </div>
            </form>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedCoord && (
          <CoordDetailModal
            coord={selectedCoord}
            ownerNickname={user?.nickname || '我'}
            onClose={() => setSelectedCoord(null)}
            onUpdated={(updated) => {
              setSelectedCoord(updated);
              setCoords((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            }}
            onDeleted={(coordId) => {
              setCoords((prev) => prev.filter((c) => c.id !== coordId));
              setSelectedCoord(null);
            }}
          />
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
