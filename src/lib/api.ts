import { apiUrl } from './config';

export interface UserSelf {
  id: number;
  username: string;
  nickname: string;
  avatar_url: string;
  bio: string;
  role: string;
  friend_code: string;
  share_slug: string;
  public_share_enabled: boolean;
  hide_prices_from_friends: boolean;
  is_demo: boolean;
  bows: number;
  email?: string;
  email_verified?: boolean;
  created_at: string;
}

export interface UserPublic {
  id: number;
  username: string;
  nickname: string;
  avatar_url: string;
  bio: string;
  friend_code: string;
  share_slug: string | null;
  hide_prices_from_friends: boolean;
}

export interface WardrobeItem {
  id: number;
  user_id: number;
  name: string;
  brand: string;
  category: string;
  status: 'owned' | 'preorder' | 'wishlist' | 'sold';
  color: string;
  size: string;
  style_tag: string;
  channel: string;
  deposit_price: number | null;
  balance_price: number | null;
  total_price: number | null;
  cost_per_wear: number | null;
  price_hidden: boolean;
  balance_due_date: string;
  purchase_date: string;
  expected_ship_date: string;
  images: string[];
  notes: string;
  is_private: boolean;
  is_demo: boolean;
  source_item_id: number | null;
  wear_count: number;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  created_at: string;
  updated_at: string;
}

export interface ItemComment {
  id: number;
  item_id: number;
  user_id: number;
  parent_id?: number | null;
  reply_to_user_id?: number | null;
  reply_to_nickname?: string | null;
  content: string;
  created_at: string;
  author_nickname: string;
  author_avatar: string;
}

export interface GuestbookReply {
  id: number;
  owner_id: number;
  author_id: number;
  parent_id: number | null;
  reply_to_user_id: number | null;
  reply_to_nickname: string | null;
  content: string;
  is_private: boolean;
  is_pinned: boolean;
  pinned_at: string | null;
  created_at: string;
  author_nickname: string;
  author_avatar: string;
}

export interface GuestbookMessage extends GuestbookReply {
  replies: GuestbookReply[];
}

export type SocialNotificationKind =
  | 'guestbook_new'
  | 'guestbook_reply'
  | 'item_comment'
  | 'item_comment_reply'
  | 'coord_comment'
  | 'coord_comment_reply';

export interface SocialNotification {
  id: number;
  recipient_id: number;
  actor_id: number;
  actor_nickname: string;
  actor_avatar: string;
  kind: SocialNotificationKind;
  target_owner_id: number;
  target_owner_nickname: string;
  guestbook_id: number | null;
  guestbook_root_id: number | null;
  item_id: number | null;
  item_comment_id: number | null;
  item_name: string | null;
  item_thumbnail: string;
  coord_id: number | null;
  coord_comment_id: number | null;
  coord_title: string | null;
  coord_thumbnail: string;
  is_private: boolean;
  preview: string;
  is_read: boolean;
  created_at: string;
}

export interface SocialUnreadSummary {
  unreadMessages: number;
  pendingRequests: number;
  totalBadge: number;
}

export interface CoordItemSummary {
  id: number;
  name: string;
  brand: string;
  category: string;
  thumbnail: string;
  is_private: boolean;
}

export interface CoordComment {
  id: number;
  coord_id: number;
  user_id: number;
  parent_id?: number | null;
  reply_to_user_id?: number | null;
  reply_to_nickname?: string | null;
  content: string;
  created_at: string;
  author_nickname: string;
  author_avatar: string;
}

export interface CoordEntry {
  id: number;
  user_id: number;
  title: string;
  worn_date: string;
  occasion: string;
  notes: string;
  photos: string[];
  is_private: boolean;
  is_demo: boolean;
  items: CoordItemSummary[];
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  created_at: string;
}

export interface StatsSummary {
  counts: { total: number; owned: number; preorder: number; wishlist: number; sold: number };
  totals: {
    ownedSpend: number;
    pendingBalance: number;
    depositPaidOnPreorders: number;
    wishlistBudget: number;
    soldRecovery: number;
  };
  dueReminders: Array<{
    id: number;
    name: string;
    brand: string;
    balance_price: number | null;
    balance_due_date: string;
    daysLeft: number;
    thumbnail: string;
  }>;
  byCategory: Array<{ category: string; count: number; amount: number }>;
  byBrand: Array<{ brand: string; count: number; amount: number }>;
  byColor: Array<{ color: string; count: number }>;
  byMonth: Array<{ month: string; count: number; amount: number }>;
}

export interface FriendEntry {
  friendship_id: number;
  public_item_count: number;
  guestbook_count?: number;
  user: UserPublic;
}

export interface FriendRequestEntry {
  friendship_id: number;
  requested_at: string;
  user: UserPublic;
}

export interface InviteCodeRow {
  code: string;
  created_by?: number | null;
  max_uses: number;
  used_count: number;
  note: string;
  is_active: number;
  created_at: string;
  creator_nickname?: string;
}

export interface BowTransaction {
  id: number;
  user_id: number;
  delta: number;
  balance_after: number;
  reason: 'invite_reward' | 'invitee_reward' | 'admin_adjust' | string;
  note: string;
  related_user_id: number | null;
  related_nickname?: string | null;
  invite_code: string;
  created_at: string;
}

export interface CatalogItem {
  id: number;
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  release_year: string;
  reference_price: number | null;
  images: string[];
  notes: string;
  created_by: number | null;
  creator_nickname: string;
  usage_count: number;
  created_at: string;
  updated_at: string;
}

export interface AdminUserRecord {
  id: number;
  username: string;
  nickname: string;
  avatar_url: string;
  bio: string;
  role: 'admin' | 'user' | string;
  friend_code: string;
  share_slug: string;
  public_share_enabled: boolean;
  hide_prices_from_friends: boolean;
  is_demo: boolean;
  is_disabled: boolean;
  bows: number;
  email?: string;
  email_verified?: boolean;
  inviter_nickname: string | null;
  created_at: string;
  item_count: number;
  public_item_count: number;
  coord_count: number;
  friend_count: number;
  last_login_at: string | null;
}

export type FeedbackCategory = 'suggestion' | 'bug' | 'catalog' | 'other';
export type FeedbackStatus = 'unread' | 'read' | 'replied';

export type AnnouncementTag = '版本更新' | '公告通知' | '活动福利';

export interface AnnouncementRecord {
  id: number;
  title: string;
  content: string;
  tag: AnnouncementTag | string;
  is_active: boolean;
  revision: number;
  created_by: number | null;
  creator_nickname: string | null;
  read_count: number;
  created_at: string;
  updated_at: string;
}

export interface FeedbackMessage {
  id: number;
  user_id: number;
  category: FeedbackCategory;
  content: string;
  contact: string;
  status: FeedbackStatus;
  admin_reply: string;
  replied_by: number | null;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
  author_username: string;
  author_nickname: string;
  author_avatar_url: string;
  author_friend_code: string;
  replied_by_nickname: string | null;
}

export interface AiStatus {
  enabled: boolean;
  configured: boolean;
  bow_cost: number;
  is_admin_exempt: boolean;
  user_bows: number;
}

export type MailProvider = '' | 'smtp' | 'resend';

export interface MailSettingsAdmin {
  enabled: boolean;
  provider: MailProvider;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  smtp_user: string;
  has_smtp_pass: boolean;
  smtp_pass_masked: string;
  has_resend_api_key: boolean;
  resend_api_key_masked: string;
  from: string;
}

export type SearchEngineProvider = '' | 'serper' | 'serpapi' | 'searchapi';
export type AiConfidence = 'high' | 'medium' | 'low';

export interface AiSettingsAdmin {
  enabled: boolean;
  api_base_url: string;
  api_key_masked: string;
  has_api_key: boolean;
  model: string;
  bow_cost: number;
  search_provider: SearchEngineProvider;
  search_api_key_masked: string;
  has_search_api_key: boolean;
  public_base_url: string;
}

export interface AiIdentifyResult {
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  reference_price: number | null;
  images: string[];
  confidence?: AiConfidence;
  notes?: string;
}

export interface AiOfficialMatch {
  storeLabel: string;
  name: string;
  brand: string;
  url: string;
  images: string[];
}

export interface AiIdentifyCandidate {
  id: string;
  name: string;
  brand: string;
  category: string;
  color: string;
  style_tag: string;
  reference_price: number | null;
  sourceLabel: string;
  url: string;
  image: string;
  matchLevel: 'exact' | 'similar' | 'catalog';
  matchScore: number;
  catalogId?: number | null;
}

export interface AiIdentifySuccess {
  recognized: true;
  result: AiIdentifyResult;
  candidates?: AiIdentifyCandidate[];
  refineToken?: string;
  freeRetriesLeft?: number;
  searchEngineUsed?: string;
  officialMatch?: AiOfficialMatch | null;
  matchedCatalog: CatalogItem[];
  bows: number;
  bowsCharged: number;
}

export interface AiIdentifyFailure {
  recognized: false;
  code: 'AI_NOT_RECOGNIZED';
  error: string;
  bows: number;
  bowsCharged: 0;
  similarCandidates?: AiIdentifyCandidate[];
  refineToken?: string;
  freeRetriesLeft?: number;
}

export interface AiIdentifyLogEntry {
  id: number;
  user_id: number;
  user_nickname: string;
  model: string;
  has_image: boolean;
  query_text: string;
  recognized: boolean;
  confidence: string;
  result_name: string;
  result_brand: string;
  search_engine: string;
  web_candidate_count: number;
  top_candidates: string[];
  reason: string;
  latency_ms: number;
  created_at: string;
}

export type AiIdentifyResponse = AiIdentifySuccess | AiIdentifyFailure;

export class ApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = typeof data.code === 'string' ? data.code : '';
    this.data = data;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(apiUrl(path), {
    ...init,
    headers,
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : '请求失败，请稍后再试',
      res.status,
      data && typeof data === 'object' ? data : {},
    );
  }
  return data as T;
}

export const api = {
  me: () => request<{ user: UserSelf }>('/auth/me'),
  login: (username: string, password: string) =>
    request<{ user: UserSelf }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  register: (payload: {
    username: string;
    password: string;
    nickname: string;
    email?: string;
    inviteCode?: string;
  }) =>
    request<{ user: UserSelf }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getRecoveryStatus: () => request<{ emailResetEnabled: boolean }>('/auth/recovery-status'),
  sendEmailBindCode: (email: string) =>
    request<{ ok: boolean; message: string }>('/auth/email/send-code', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  verifyEmailBind: (email: string, code: string) =>
    request<{ user: UserSelf }>('/auth/email/verify', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    }),
  requestPasswordReset: (email: string) =>
    request<{ ok: boolean; message: string }>('/auth/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  confirmPasswordReset: (email: string, code: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword }),
    }),
  verifyResetToken: (token: string) =>
    request<{ valid: boolean; nickname: string; usernameMasked: string; expires_at: string }>(
      `/auth/reset-token/verify?token=${encodeURIComponent(token)}`,
    ),
  confirmResetToken: (token: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/reset-token/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),
  adminGetMailSettings: () => request<{ settings: MailSettingsAdmin }>('/admin/mail-settings'),
  adminUpdateMailSettings: (payload: {
    enabled?: boolean;
    provider?: MailProvider;
    smtp_host?: string;
    smtp_port?: number;
    smtp_secure?: boolean;
    smtp_user?: string;
    smtp_pass?: string;
    clear_smtp_pass?: boolean;
    resend_api_key?: string;
    clear_resend_api_key?: boolean;
    from?: string;
  }) =>
    request<{ settings: MailSettingsAdmin }>('/admin/mail-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminTestMailSettings: (payload: {
    to: string;
    provider?: MailProvider;
    smtp_host?: string;
    smtp_port?: number;
    smtp_secure?: boolean;
    smtp_user?: string;
    smtp_pass?: string;
    resend_api_key?: string;
    from?: string;
  }) =>
    request<{ ok: boolean; error?: string }>('/admin/mail-settings/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getRegisterPromo: () =>
    request<{ active: boolean; bonus_bows: number; ends_at: string }>('/auth/promo'),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  updateProfile: (payload: Record<string, unknown>) =>
    request<{ user: UserSelf }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  clearDemo: () =>
    request<{ ok: boolean; removedItems: number; removedCoords: number }>('/auth/clear-demo', {
      method: 'POST',
    }),

  listMyInvites: (scope: 'mine' | 'all' = 'mine') =>
    request<{ invites: InviteCodeRow[] }>(`/invites?scope=${scope}`),
  createMyInvite: (payload: { code?: string; max_uses: number; note: string }) =>
    request<{ invite: InviteCodeRow }>('/invites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleMyInvite: (code: string, is_active: boolean) =>
    request<{ invite: InviteCodeRow }>(`/invites/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active }),
    }),
  listBowTransactions: () =>
    request<{ bows: number; transactions: BowTransaction[] }>('/bows/transactions'),

  listInvites: () => request<{ invites: InviteCodeRow[] }>('/admin/invites'),
  createInvite: (payload: { code?: string; max_uses: number; note: string }) =>
    request<{ invite: InviteCodeRow }>('/admin/invites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleInvite: (code: string, is_active: boolean) =>
    request<{ invite: InviteCodeRow }>(`/admin/invites/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active }),
    }),

  uploadFiles: async (files: File[]): Promise<string[]> => {
    const fd = new FormData();
    for (const file of files) fd.append('files', file);
    const data = await request<{ urls: string[] }>('/upload', { method: 'POST', body: fd });
    return data.urls;
  },

  listItems: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v && v !== 'all') qs.set(k, v);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      items: WardrobeItem[];
      total?: number;
      page?: number;
      pageSize?: number;
      hasMore?: boolean;
    }>(`/items${suffix}`);
  },
  getItemDetail: (id: number) =>
    request<{
      item: WardrobeItem;
      comments: ItemComment[];
      coords: Array<{ id: number; title: string; worn_date: string; occasion: string; photos: string[] }>;
    }>(`/items/${id}`),
  createItem: (payload: Record<string, unknown>) =>
    request<{ item: WardrobeItem }>('/items', { method: 'POST', body: JSON.stringify(payload) }),
  updateItem: (id: number, payload: Record<string, unknown>) =>
    request<{ item: WardrobeItem }>(`/items/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteItem: (id: number) => request<{ ok: boolean }>(`/items/${id}`, { method: 'DELETE' }),
  completeBalance: (id: number) =>
    request<{ item: WardrobeItem }>(`/items/${id}/complete-balance`, { method: 'POST' }),
  getStats: () => request<StatsSummary>('/stats/summary'),

  listCoords: () => request<{ coords: CoordEntry[] }>('/coords'),
  createCoord: (payload: Record<string, unknown>) =>
    request<{ coord: CoordEntry }>('/coords', { method: 'POST', body: JSON.stringify(payload) }),
  updateCoord: (id: number, payload: Record<string, unknown>) =>
    request<{ coord: CoordEntry }>(`/coords/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteCoord: (id: number) => request<{ ok: boolean }>(`/coords/${id}`, { method: 'DELETE' }),
  getCoordDetail: (id: number) =>
    request<{ coord: CoordEntry; owner: UserPublic; comments: CoordComment[] }>(`/coords/${id}`),
  toggleCoordLike: (coordId: number) =>
    request<{ liked: boolean; like_count: number }>(`/coords/${coordId}/like`, { method: 'POST' }),
  addCoordComment: (
    coordId: number,
    content: string,
    options?: { parent_id?: number | null; reply_to_user_id?: number | null },
  ) =>
    request<{ comment: CoordComment }>(`/coords/${coordId}/comments`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        parent_id: options?.parent_id ?? undefined,
        reply_to_user_id: options?.reply_to_user_id ?? undefined,
      }),
    }),
  deleteCoordComment: (coordId: number, commentId: number) =>
    request<{ ok: boolean }>(`/coords/${coordId}/comments/${commentId}`, { method: 'DELETE' }),

  listFriends: () =>
    request<{
      friends: FriendEntry[];
      incomingRequests: FriendRequestEntry[];
      outgoingRequests: FriendRequestEntry[];
    }>('/friends'),
  sendFriendRequest: (query: string) =>
    request<{ status: string; message: string }>('/friends/request', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),
  respondFriendRequest: (friendshipId: number, action: 'accept' | 'decline') =>
    request<{ ok: boolean; status: string }>(`/friends/${friendshipId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  removeFriend: (friendshipId: number) =>
    request<{ ok: boolean }>(`/friends/${friendshipId}`, { method: 'DELETE' }),
  getFriendWardrobe: (userId: number) =>
    request<{ owner: UserPublic; items: WardrobeItem[]; coords: CoordEntry[] }>(
      `/friends/${userId}/wardrobe`,
    ),

  toggleLike: (itemId: number) =>
    request<{ liked: boolean; like_count: number }>(`/items/${itemId}/like`, { method: 'POST' }),
  addComment: (
    itemId: number,
    content: string,
    options?: { parent_id?: number | null; reply_to_user_id?: number | null },
  ) =>
    request<{ comment: ItemComment }>(`/items/${itemId}/comments`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        parent_id: options?.parent_id ?? undefined,
        reply_to_user_id: options?.reply_to_user_id ?? undefined,
      }),
    }),
  deleteComment: (itemId: number, commentId: number) =>
    request<{ ok: boolean }>(`/items/${itemId}/comments/${commentId}`, { method: 'DELETE' }),
  copyToWishlist: (itemId: number) =>
    request<{ item: WardrobeItem }>(`/items/${itemId}/copy-to-wishlist`, { method: 'POST' }),

  getGuestbook: (userId: number) =>
    request<{ owner: UserPublic; messages: GuestbookMessage[]; totalCount: number }>(
      `/friends/${userId}/guestbook`,
    ),
  postGuestbookMessage: (
    userId: number,
    payload: {
      content: string;
      is_private?: boolean;
      parent_id?: number | null;
      reply_to_user_id?: number | null;
    },
  ) =>
    request<{ message: GuestbookMessage | GuestbookReply }>(`/friends/${userId}/guestbook`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleGuestbookPin: (id: number, pinned?: boolean) =>
    request<{ ok: boolean; id: number; is_pinned: boolean; pinned_at: string | null }>(
      `/guestbook/${id}/pin`,
      {
        method: 'PATCH',
        body: JSON.stringify(typeof pinned === 'boolean' ? { pinned } : {}),
      },
    ),
  deleteGuestbookMessage: (id: number) =>
    request<{ ok: boolean }>(`/guestbook/${id}`, { method: 'DELETE' }),

  getSocialUnreadCount: () => request<SocialUnreadSummary>('/notifications/unread-count'),
  listNotifications: (limit = 50) =>
    request<{ notifications: SocialNotification[]; unreadCount: number }>(
      `/notifications?limit=${encodeURIComponent(String(limit))}`,
    ),
  markNotificationRead: (id: number) =>
    request<{ ok: boolean; unreadCount: number }>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<{ ok: boolean; unreadCount: number }>('/notifications/read-all', { method: 'POST' }),

  getPublicShare: (slug: string) =>
    request<{ owner: UserPublic; items: WardrobeItem[]; coords: CoordEntry[] }>(
      `/public/share/${encodeURIComponent(slug)}`,
    ),

  listCatalog: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v && v !== 'all') qs.set(k, v);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      items: CatalogItem[];
      brands: string[];
      total?: number;
      page?: number;
      pageSize?: number;
      hasMore?: boolean;
    }>(`/catalog${suffix}`);
  },
  createCatalogItem: (payload: Record<string, unknown>) =>
    request<{ item: CatalogItem; existed: boolean }>('/catalog', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCatalogItem: (id: number, payload: Record<string, unknown>) =>
    request<{ item: CatalogItem }>(`/catalog/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCatalogItem: (id: number) =>
    request<{ ok: boolean }>(`/catalog/${id}`, { method: 'DELETE' }),
  catalogToWishlist: (id: number) =>
    request<{ id: number }>(`/catalog/${id}/to-wishlist`, { method: 'POST' }),
  syncMineToCatalog: () =>
    request<{ added: number; skipped: number }>('/catalog/sync-mine', { method: 'POST' }),
  importCatalogCsv: (csvText: string) =>
    request<{ added: number; skipped: number; errors: string[] }>('/catalog/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    }),
  importLolibraryUrls: (urls: string[], saveToCatalog = true) =>
    request<{
      imported: Array<{ item: CatalogItem; existed: boolean; sourceUrl: string }>;
      added: number;
      skipped: number;
      failed: Array<{ url: string; error: string }>;
    }>('/catalog/import-lolibrary', {
      method: 'POST',
      body: JSON.stringify({ urls, saveToCatalog }),
    }),

  adminListUsers: (q = '') => {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return request<{
      users: AdminUserRecord[];
      summary: { totalUsers: number; adminCount: number; disabledCount: number; totalItems: number };
    }>(`/admin/users${qs}`);
  },
  adminUpdateUser: (id: number, payload: { role?: 'admin' | 'user'; is_disabled?: boolean; nickname?: string }) =>
    request<{ user: AdminUserRecord }>(`/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminResetUserPassword: (id: number, newPassword: string) =>
    request<{ ok: boolean }>(`/admin/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  adminCreateResetLink: (id: number) =>
    request<{ token: string; expires_at: string }>(`/admin/users/${id}/reset-link`, {
      method: 'POST',
    }),
  adminAdjustBows: (id: number, delta: number, note = '') =>
    request<{ user: AdminUserRecord; transaction: BowTransaction }>(`/admin/users/${id}/bows`, {
      method: 'POST',
      body: JSON.stringify({ delta, note }),
    }),
  adminDeleteUser: (id: number) =>
    request<{ ok: boolean }>(`/admin/users/${id}`, { method: 'DELETE' }),

  listFeedback: (status?: FeedbackStatus | 'all') =>
    request<{ messages: FeedbackMessage[]; unreadCount: number }>(
      status && status !== 'all' ? `/feedback?status=${encodeURIComponent(status)}` : '/feedback'
    ),

  getFeedbackUnreadCount: () =>
    request<{ unreadCount: number }>('/feedback/unread-count'),

  createFeedback: (payload: { category: FeedbackCategory; content: string; contact?: string }) =>
    request<{ message: FeedbackMessage }>('/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFeedback: (id: number, payload: { status?: FeedbackStatus; adminReply?: string }) =>
    request<{ message: FeedbackMessage; unreadCount: number }>(`/feedback/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteFeedback: (id: number) =>
    request<{ ok: boolean }>(`/feedback/${id}`, { method: 'DELETE' }),

  getUnreadAnnouncements: () =>
    request<{ announcements: AnnouncementRecord[] }>('/announcements/unread'),

  markAnnouncementRead: (id: number) =>
    request<{ ok: boolean }>(`/announcements/${id}/read`, { method: 'POST' }),

  adminListAnnouncements: () =>
    request<{ announcements: AnnouncementRecord[] }>('/admin/announcements'),

  adminCreateAnnouncement: (payload: { title: string; content: string; tag: AnnouncementTag }) =>
    request<{ announcement: AnnouncementRecord }>('/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateAnnouncement: (
    id: number,
    payload: {
      title?: string;
      content?: string;
      tag?: AnnouncementTag;
      is_active?: boolean;
      repush?: boolean;
    },
  ) =>
    request<{ announcement: AnnouncementRecord }>(`/admin/announcements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminDeleteAnnouncement: (id: number) =>
    request<{ ok: boolean }>(`/admin/announcements/${id}`, { method: 'DELETE' }),

  getAiStatus: () => request<AiStatus>('/ai/status'),

  identifyDressWithAi: (payload: {
    query?: string;
    imageUrl?: string;
    imageUrls?: string[];
    refineToken?: string;
    feedback?: string;
  }) =>
    request<AiIdentifySuccess>('/ai/identify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminGetAiSettings: () => request<{ settings: AiSettingsAdmin }>('/admin/ai-settings'),

  adminGetAiLogs: () => request<{ logs: AiIdentifyLogEntry[] }>('/admin/ai-settings/logs'),

  adminUpdateAiSettings: (payload: {
    enabled?: boolean;
    api_base_url?: string;
    api_key?: string;
    clear_api_key?: boolean;
    model?: string;
    bow_cost?: number;
    search_provider?: SearchEngineProvider;
    search_api_key?: string;
    clear_search_api_key?: boolean;
    public_base_url?: string;
  }) =>
    request<{ settings: AiSettingsAdmin }>('/admin/ai-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminTestAiSettings: (payload?: { api_base_url?: string; api_key?: string; model?: string }) =>
    request<{ ok: boolean; latencyMs?: number; reply?: string; error?: string }>('/admin/ai-settings/test', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  adminTestSearchSettings: (payload?: { search_provider?: SearchEngineProvider; search_api_key?: string }) =>
    request<{ ok: boolean; latencyMs?: number; resultCount?: number; error?: string }>(
      '/admin/ai-settings/test-search',
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      },
    ),
};
