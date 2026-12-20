/**
 * LOVELO 统一 iOS 丝滑阻尼动效参数
 * - 曲线：柔和起步 + 绵长减速停稳，零多余晃动
 * - 时长：舒展在 240–420ms 之间，避免过快突兀
 * - 弹簧：临界阻尼，支持快速连点中途打断转向
 */

export const IOS_EASE = [0.32, 0.72, 0, 1] as const;

export const IOS_SHEET_ENTER = { duration: 0.42, ease: IOS_EASE } as const;
export const IOS_SHEET_EXIT = { duration: 0.3, ease: IOS_EASE } as const;

export const IOS_MODAL_ENTER = { duration: 0.34, ease: IOS_EASE } as const;
export const IOS_MODAL_EXIT = { duration: 0.24, ease: IOS_EASE } as const;

export const IOS_BACKDROP_ENTER = { duration: 0.32, ease: IOS_EASE } as const;
export const IOS_BACKDROP_EXIT = { duration: 0.24, ease: IOS_EASE } as const;

export const IOS_PAGE_TAB = { duration: 0.34, ease: IOS_EASE } as const;
export const IOS_PAGE_PUSH = { duration: 0.36, ease: IOS_EASE } as const;
export const IOS_PAGE_POP = { duration: 0.32, ease: IOS_EASE } as const;

export const IOS_LIGHTBOX_TRANSITION = { duration: 0.36, ease: IOS_EASE } as const;
export const IOS_PANEL_FADE = { duration: 0.28, ease: IOS_EASE } as const;
export const IOS_HEIGHT_TRANSITION = { duration: 0.38, ease: IOS_EASE } as const;

/** 临界阻尼弹簧（无回弹抖动，适合共享滑块） */
export const IOS_SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 34,
  mass: 0.9,
};

/** 轻按压反馈弹簧 */
export const IOS_SPRING_PRESS = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export type RouteTransitionKind = 'tab' | 'push' | 'pop';

const PRIMARY_ROUTES = new Set(['/', '/coords', '/ledger', '/friends', '/me']);

function pathDepth(pathname: string): number {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return 0;
  return clean.split('/').filter(Boolean).length;
}

let lastPathname: string | null = null;
let lastResolvedKind: RouteTransitionKind = 'tab';

/**
 * 依据路径变化判定路由过渡方向：
 * - 一级 Tab 互切：tab（轻淡入 + 6px 轻浮）
 * - 进入更深子页：push（轻推进 18px → 0）
 * - 返回浅层页：pop（轻滑回 -14px → 0）
 */
export function resolveRouteTransition(pathname: string): RouteTransitionKind {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (lastPathname === null) {
    lastPathname = clean;
    lastResolvedKind = 'tab';
    return 'tab';
  }
  if (lastPathname === clean) {
    return lastResolvedKind;
  }

  const prev = lastPathname;
  lastPathname = clean;

  if (PRIMARY_ROUTES.has(prev) && PRIMARY_ROUTES.has(clean)) {
    lastResolvedKind = 'tab';
    return 'tab';
  }

  const prevDepth = pathDepth(prev);
  const nextDepth = pathDepth(clean);
  if (nextDepth > prevDepth) {
    lastResolvedKind = 'push';
  } else if (nextDepth < prevDepth) {
    lastResolvedKind = 'pop';
  } else {
    lastResolvedKind = 'tab';
  }
  return lastResolvedKind;
}
