import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Image,
  KeyRound,
  LogOut,
  Mail,
  Megaphone,
  MessageCircleHeart,
  Share2,
  Smartphone,
  Sparkles,
  UserRoundPen,
  Users,
} from 'lucide-react';
import { BowMark } from '../components/BowMark';
import { CornerFlourishes, PearlDivider } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api, type StatsSummary } from '../lib/api';
import { assetUrl } from '../lib/config';
import { shouldShowAppPromo } from '../lib/native';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [coordsCount, setCoordsCount] = useState(0);
  const [friendsCount, setFriendsCount] = useState(0);
  const [unreadFeedback, setUnreadFeedback] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    Promise.all([
      api.getStats().catch(() => null),
      api.listCoords().catch(() => ({ coords: [] })),
      api.listFriends().catch(() => ({ friends: [] })),
      user?.role === 'admin'
        ? api.getFeedbackUnreadCount().catch(() => ({ unreadCount: 0 }))
        : Promise.resolve({ unreadCount: 0 }),
    ]).then(([s, c, f, fb]) => {
      if (s) setStats(s);
      setCoordsCount(c.coords.length);
      setFriendsCount(f.friends.length);
      setUnreadFeedback(fb.unreadCount);
    });
  }, [user?.role]);

  if (!user) return null;

  const copyFriendCode = async () => {
    await navigator.clipboard.writeText(user.friend_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Profile Summary Card */}
        <section className="dollhouse-card p-5 sm:p-6 bg-[var(--surface-blush)] space-y-4">
          <CornerFlourishes />
          <div className="flex items-center gap-4">
            <Link
              to="/me/settings"
              aria-label="编辑个人资料"
              className="shrink-0 rounded-2xl transition-transform duration-[260ms] ease-[var(--ease-ios)] active:scale-95"
            >
              {user.avatar_url ? (
                <img
                  src={assetUrl(user.avatar_url)}
                  alt={user.nickname}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-[var(--gold)] bg-white"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white border-2 border-[var(--gold)] text-[var(--accent-hover)] font-display text-3xl font-bold flex items-center justify-center">
                  {user.nickname.slice(0, 1)}
                </div>
              )}
            </Link>

            <div className="min-w-0 flex-1">
              <Link
                to="/me/settings"
                className="inline-block max-w-full hover:text-[var(--accent-hover)] transition-colors duration-[260ms] ease-[var(--ease-ios)]"
              >
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)] hover:text-[var(--accent-hover)] truncate transition-colors duration-[260ms] ease-[var(--ease-ios)]">
                  {user.nickname}
                </h1>
              </Link>
              {user.bio && (
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-0.5 line-clamp-2">
                  {user.bio}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={copyFriendCode}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[var(--border-lace)] text-xs font-semibold text-[var(--accent-hover)] cursor-pointer"
                >
                  <span className="tabular-nums">好友码 {user.friend_code}</span>
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-[#4F8B6D]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                <Link
                  to="/me/invites"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[var(--border-lace)] text-xs font-semibold text-[var(--accent-hover)] hover:bg-[var(--surface-soft)] transition-colors"
                >
                  <BowMark className="w-3.5 h-3.5" />
                  <span className="tabular-nums">{user.bows ?? 0} 蝴蝶结</span>
                </Link>
              </div>
            </div>
          </div>

          <PearlDivider />

          <div className="grid grid-cols-4 gap-2 text-center">
            <Link to="/" className="bg-white/85 rounded-2xl py-2.5 px-1 border border-[var(--border-lace)]">
              <div className="font-bold text-base sm:text-lg text-[var(--accent-hover)] tabular-nums">
                {stats?.counts.owned ?? 0}
              </div>
              <div className="text-xs text-[var(--ink-muted)]">在柜单品</div>
            </Link>
            <Link to="/ledger" className="bg-white/85 rounded-2xl py-2.5 px-1 border border-[var(--border-lace)]">
              <div className="font-bold text-base sm:text-lg text-[#B3752E] tabular-nums">
                {stats?.counts.preorder ?? 0}
              </div>
              <div className="text-xs text-[var(--ink-muted)]">待补尾款</div>
            </Link>
            <Link to="/coords" className="bg-white/85 rounded-2xl py-2.5 px-1 border border-[var(--border-lace)]">
              <div className="font-bold text-base sm:text-lg text-[var(--ink)] tabular-nums">{coordsCount}</div>
              <div className="text-xs text-[var(--ink-muted)]">穿搭日记</div>
            </Link>
            <Link to="/friends" className="bg-white/85 rounded-2xl py-2.5 px-1 border border-[var(--border-lace)]">
              <div className="font-bold text-base sm:text-lg text-[var(--ink)] tabular-nums">{friendsCount}</div>
              <div className="text-xs text-[var(--ink-muted)]">互关亲友</div>
            </Link>
          </div>
        </section>

        {/* Clean Uniform Menu List */}
        <section className="lace-card divide-y divide-[#F5DFE6] overflow-hidden">
          <Link
            to="/me/settings"
            className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <UserRoundPen className="w-[18px] h-[18px]" />
              </span>
              <span className="font-semibold text-sm sm:text-base">个人资料</span>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
          </Link>

          <Link
            to="/me/catalog"
            className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <BookOpen className="w-[18px] h-[18px]" />
              </span>
              <span className="font-semibold text-sm sm:text-base">公共图鉴库</span>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
          </Link>

          <Link
            to="/me/share"
            className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Share2 className="w-[18px] h-[18px]" />
              </span>
              <span className="font-semibold text-sm sm:text-base">公开衣橱分享</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-[var(--ink-muted)]">
                {user.public_share_enabled ? '已开启' : '已关闭'}
              </span>
              <ChevronRight className="w-5 h-5 text-[var(--ink-muted)]" />
            </div>
          </Link>

          <Link
            to="/me/poster"
            className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Image className="w-[18px] h-[18px]" />
              </span>
              <span className="font-semibold text-sm sm:text-base">衣橱总结海报</span>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
          </Link>

          <Link
            to="/me/invites"
            className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <KeyRound className="w-[18px] h-[18px]" />
              </span>
              <span className="font-semibold text-sm sm:text-base">邀请与蝴蝶结</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-[var(--accent-hover)] font-semibold tabular-nums">
                {user.bows ?? 0} 个
              </span>
              <ChevronRight className="w-5 h-5 text-[var(--ink-muted)]" />
            </div>
          </Link>

          {user.role === 'admin' && (
            <>
              <Link
                to="/me/users"
                className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Users className="w-[18px] h-[18px]" />
                  </span>
                  <span className="font-semibold text-sm sm:text-base">用户管理</span>
                </div>
                <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
              </Link>

              <Link
                to="/me/announcements"
                className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Megaphone className="w-[18px] h-[18px]" />
                  </span>
                  <span className="font-semibold text-sm sm:text-base">公告管理</span>
                </div>
                <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
              </Link>

              <Link
                to="/me/ai-settings"
                className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Sparkles className="w-[18px] h-[18px]" />
                  </span>
                  <span className="font-semibold text-sm sm:text-base">AI 接口设置</span>
                </div>
                <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
              </Link>

              <Link
                to="/me/mail-settings"
                className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Mail className="w-[18px] h-[18px]" />
                  </span>
                  <span className="font-semibold text-sm sm:text-base">邮件服务设置</span>
                </div>
                <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
              </Link>
            </>
          )}

          {shouldShowAppPromo() && (
            <Link
              to="/download"
              className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Smartphone className="w-[18px] h-[18px]" />
                </span>
                <span className="font-semibold text-sm sm:text-base">手机 App / 安装到桌面</span>
              </div>
              <ChevronRight className="w-5 h-5 text-[var(--ink-muted)] shrink-0" />
            </Link>
          )}

          <Link
            to="/me/feedback"
            className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--surface-soft)] transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <MessageCircleHeart className="w-[18px] h-[18px]" />
              </span>
              <span className="font-semibold text-sm sm:text-base">
                {user.role === 'admin' ? '开发者留言箱' : '向开发者留言'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {user.role === 'admin' && unreadFeedback > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#D96B8A] text-white tabular-nums">
                  {unreadFeedback} 条未读
                </span>
              )}
              <ChevronRight className="w-5 h-5 text-[var(--ink-muted)]" />
            </div>
          </Link>
        </section>

        <button
          type="button"
          onClick={logout}
          className="w-full lace-card py-3.5 text-sm font-semibold text-[#B83B5E] hover:bg-[#FFF0F3] flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          退出当前账号
        </button>
      </div>
    </Layout>
  );
}
