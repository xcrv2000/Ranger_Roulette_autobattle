import { ICON_SHEET_URLS } from '../data/iconAtlas';

const CRITICAL_ASSETS = [
  ...ICON_SHEET_URLS,
  '/assets/images/gunslinger.png',
  '/assets/images/gunslinger_nohat.png',
  '/assets/images/croissant.png',
  '/assets/ui/arena_bg.jpg',
  '/assets/ui/prop_mailbox.jpg',
  '/assets/ui/prop_forge.jpg',
];

let preloaded = false;

/**
 * 在应用启动时静默预热全部图集与核心贴图，确保进入研发室和战斗舞台时子弹图标 0 延迟呈现。
 */
export function preloadGameAssets(): void {
  if (preloaded || typeof window === 'undefined') return;
  preloaded = true;
  for (const url of CRITICAL_ASSETS) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}
