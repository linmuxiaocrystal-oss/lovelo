export const BASE_PATH: string =
  typeof __APP_BASE_PATH__ === 'string' ? __APP_BASE_PATH__ : '/lovelo';

export const API_ORIGIN: string =
  typeof __APP_API_ORIGIN__ === 'string' ? __APP_API_ORIGIN__ : '';

export const API_BASE_PATH: string =
  typeof __APP_API_BASE_PATH__ === 'string' ? __APP_API_BASE_PATH__ : BASE_PATH;

export const IS_LOCAL_NATIVE_BUNDLE: boolean =
  typeof __APP_LOCAL_NATIVE__ === 'boolean' ? __APP_LOCAL_NATIVE__ : false;

const PUBLIC_BASE_PATH = API_BASE_PATH || BASE_PATH;

export function apiUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${API_ORIGIN}${API_BASE_PATH}/api${clean}`;
}

export function assetUrl(path: string): string {
  if (!path) return '';
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('data:') ||
    path.startsWith('blob:')
  ) {
    return path;
  }

  if (IS_LOCAL_NATIVE_BUNDLE) {
    const clean = path.startsWith('/') ? path : `/${path}`;
    const apiPrefix = API_BASE_PATH && clean.startsWith(`${API_BASE_PATH}/`) ? API_BASE_PATH : '';
    const stripped = apiPrefix ? clean.slice(apiPrefix.length) : clean;
    if (stripped.startsWith('/uploads/') || stripped.startsWith('/downloads/')) {
      return `${API_ORIGIN}${API_BASE_PATH}${stripped}`;
    }
    return stripped;
  }

  if (BASE_PATH && path.startsWith(`${BASE_PATH}/`)) {
    return path;
  }
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_PATH}${clean}`;
}

export const PENDING_INVITE_STORAGE_KEY = 'lovelo_pending_invite';

export function publicOrigin(): string {
  if (typeof window !== 'undefined' && !IS_LOCAL_NATIVE_BUNDLE) {
    const { protocol, hostname, origin } = window.location;
    const isHttp = protocol === 'http:' || protocol === 'https:';
    const isLocalOrNative =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.local') ||
      origin.startsWith('capacitor://');
    if (isHttp && !isLocalOrNative) {
      return origin;
    }
  }
  return API_ORIGIN || 'https://ovochat.xyz';
}

export function publicShareLink(slug: string): string {
  return `${publicOrigin()}${PUBLIC_BASE_PATH}/share/${slug}`;
}

export function publicInviteLink(code: string): string {
  const clean = code.trim().toUpperCase();
  return `${publicOrigin()}${PUBLIC_BASE_PATH}/auth?invite=${encodeURIComponent(clean)}`;
}

export function publicPasswordResetLink(token: string): string {
  return `${publicOrigin()}${PUBLIC_BASE_PATH}/reset-password?token=${encodeURIComponent(token.trim())}`;
}
