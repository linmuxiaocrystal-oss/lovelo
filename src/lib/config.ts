declare const __APP_BASE_PATH__: string;

export const BASE_PATH: string = typeof __APP_BASE_PATH__ === 'string' ? __APP_BASE_PATH__ : '/lovelo';

export function apiUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_PATH}/api${clean}`;
}

export function assetUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  if (BASE_PATH && path.startsWith(`${BASE_PATH}/`)) {
    return path;
  }
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_PATH}${clean}`;
}

export function publicShareLink(slug: string): string {
  if (typeof window === 'undefined') return `${BASE_PATH}/share/${slug}`;
  return `${window.location.origin}${BASE_PATH}/share/${slug}`;
}
