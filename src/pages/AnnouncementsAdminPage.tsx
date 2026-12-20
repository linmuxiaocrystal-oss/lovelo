import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { ArrowLeft, Edit3, Megaphone, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { LaceDivider } from '../components/LaceDivider';
import { Layout } from '../components/Layout';
import { MotionSheetModal } from '../components/MotionOverlay';
import { useAuth } from '../context/AuthContext';
import { api, type AnnouncementRecord, type AnnouncementTag } from '../lib/api';

const TAG_OPTIONS: AnnouncementTag[] = ['版本更新', '公告通知', '活动福利'];

function formatDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function AnnouncementsAdminPage() {
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Create form
  const [tag, setTag] = useState<AnnouncementTag>('版本更新');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  // Edit modal
  const [editing, setEditing] = useState<AnnouncementRecord | null>(null);
  const [editTag, setEditTag] = useState<AnnouncementTag>('公告通知');
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminListAnnouncements();
      setAnnouncements(res.announcements);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载公告失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadList();
    }
  }, [user?.role, loadList]);

  if (!user) return null;
  if (user.role !== 'admin') {
    return <Navigate to="/me" replace />;
  }

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.adminCreateAnnouncement({
        tag,
        title: title.trim(),
        content: content.trim(),
      });
      setAnnouncements((prev) => [res.announcement, ...prev]);
      setTitle('');
      setContent('');
      setNotice('已发布公告，所有成员打开网页或 App 后将收到通知');
    } catch (err) {
      setError(err instanceof Error ? err.message : '发布失败');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (ann: AnnouncementRecord) => {
    setEditing(ann);
    setEditTag((TAG_OPTIONS.includes(ann.tag as AnnouncementTag) ? ann.tag : '公告通知') as AnnouncementTag);
    setEditTitle(ann.title);
    setEditContent(ann.content);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.adminUpdateAnnouncement(editing.id, {
        tag: editTag,
        title: editTitle.trim(),
        content: editContent.trim(),
      });
      setAnnouncements((prev) => prev.map((x) => (x.id === editing.id ? res.announcement : x)));
      setEditing(null);
      setNotice('公告已更新');
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (ann: AnnouncementRecord) => {
    setError('');
    setNotice('');
    try {
      const res = await api.adminUpdateAnnouncement(ann.id, { is_active: !ann.is_active });
      setAnnouncements((prev) => prev.map((x) => (x.id === ann.id ? res.announcement : x)));
      setNotice(res.announcement.is_active ? '公告已恢复展示' : '公告已下线');
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleRepush = async (ann: AnnouncementRecord) => {
    if (!window.confirm(`确定重新推送「${ann.title}」吗？所有成员（包括之前点过已读的人）将再次收到弹窗。`)) {
      return;
    }
    setError('');
    setNotice('');
    try {
      const res = await api.adminUpdateAnnouncement(ann.id, { repush: true });
      setAnnouncements((prev) => prev.map((x) => (x.id === ann.id ? res.announcement : x)));
      setNotice(`已重新推送「${ann.title}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '推送失败');
    }
  };

  const handleDelete = async (ann: AnnouncementRecord) => {
    if (!window.confirm(`确定删除公告「${ann.title}」吗？`)) return;
    setError('');
    setNotice('');
    try {
      await api.adminDeleteAnnouncement(ann.id);
      setAnnouncements((prev) => prev.filter((x) => x.id !== ann.id));
      setNotice('公告已删除');
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败');
    }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5">
        <Link
          to="/me"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的
        </Link>

        <div className="flex items-center gap-2.5">
          <Megaphone className="w-7 h-7 text-[var(--accent)] shrink-0" />
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
            公告管理
          </h1>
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

        {/* Publish New Announcement */}
        <form onSubmit={handlePublish} className="dollhouse-card p-5 sm:p-6 space-y-4">
          <CornerFlourishes />
          <div>
            <div className="text-xs font-semibold text-[var(--ink-muted)] mb-2">公告标签</div>
            <div className="flex flex-wrap gap-2">
              {TAG_OPTIONS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTag(t)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                    tag === t
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-[var(--surface-soft)] text-[var(--ink-muted)] border-[var(--border-lace)] hover:text-[var(--ink)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">公告标题 *</label>
            <input
              type="text"
              required
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：安卓 App 与蝴蝶结积分已上线"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">公告内容 *</label>
            <textarea
              required
              rows={4}
              maxLength={2000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="输入面向全部成员的公告正文（支持换行）"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm resize-y"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !title.trim() || !content.trim()}
              className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              {busy ? '发布中...' : '立即发布'}
            </button>
          </div>
        </form>

        {/* History List */}
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold">已发布公告（{announcements.length}）</h2>
          {loading ? (
            <div className="lace-card h-24 animate-pulse bg-[var(--surface-soft)]" />
          ) : announcements.length === 0 ? (
            <div className="lace-card p-8 text-center text-sm text-[var(--ink-muted)]">暂无公告</div>
          ) : (
            announcements.map((ann) => (
              <article key={ann.id} className="lace-card p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-blush)] text-[var(--accent)]">
                        {ann.tag}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          ann.is_active
                            ? 'bg-[#F0FAF4] text-[#2F7D56] border-[#BFE4CE]'
                            : 'bg-[#F5F0F2] text-[var(--ink-muted)] border-[#E5D8DD]'
                        }`}
                      >
                        {ann.is_active ? '展示中' : '已下线'}
                      </span>
                      <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                        {formatDateTime(ann.updated_at)} · {ann.read_count} 人已读
                      </span>
                    </div>
                    <h3 className="font-bold text-base text-[var(--ink)]">{ann.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(ann)}
                    title="删除公告"
                    className="p-2 rounded-full text-[var(--ink-muted)] hover:text-[#B83B5E] hover:bg-[#FFF0F3] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-sm text-[var(--ink)] whitespace-pre-wrap break-words leading-relaxed">
                  {ann.content}
                </p>

                <div className="pt-2 border-t border-dotted border-[var(--gold)] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(ann)}
                    className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[var(--accent)]" />
                    编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRepush(ann)}
                    className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" />
                    重新推送
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(ann)}
                    className="btn-soft px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                  >
                    {ann.is_active ? '下线' : '重新上线'}
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      </div>

      {/* Edit Modal */}
      <AnimatePresence>
        {editing && (
          <MotionSheetModal
            onClose={() => setEditing(null)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/40 md:backdrop-blur-[2px]"
            panelClassName="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/85 shadow-2xl overflow-hidden"
            ariaLabel="编辑公告"
            disableBackdropClose
          >
            {(dragControls) => (
              <>
                <div
                  className="bg-[var(--surface-soft)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">编辑公告</h2>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="flex flex-wrap gap-2">
                {TAG_OPTIONS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setEditTag(t)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                      editTag === t
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'bg-[var(--surface-soft)] text-[var(--ink-muted)] border-[var(--border-lace)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">标题</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">正文</label>
                <textarea
                  required
                  rows={4}
                  maxLength={2000}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="btn-soft px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary px-5 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  保存修改
                </button>
              </div>
            </form>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>
    </Layout>
  );
}
