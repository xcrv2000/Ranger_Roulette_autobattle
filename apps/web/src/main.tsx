import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';

function isEditableNode(node: EventTarget | Node | null): boolean {
  if (!node || !(node instanceof Node)) return false;
  const el = node instanceof HTMLElement ? node : node.parentElement;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(el.closest('input, textarea, [contenteditable="true"]'));
}

// 全局屏蔽移动端（Safari / 夸克 / Chrome 等）长按弹出系统菜单、选词与复制浮窗，同时保留输入框正常使用
if (typeof document !== 'undefined') {
  document.addEventListener(
    'contextmenu',
    (e) => {
      if (!isEditableNode(e.target)) {
        e.preventDefault();
      }
    },
    { passive: false },
  );

  document.addEventListener('selectstart', (e) => {
    if (!isEditableNode(e.target)) {
      e.preventDefault();
    }
  });

  document.addEventListener('selectionchange', () => {
    const active = document.activeElement;
    if (isEditableNode(active)) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    if (isEditableNode(sel.anchorNode) || isEditableNode(sel.focusNode)) return;
    sel.removeAllRanges();
  });

  document.addEventListener('dragstart', (e) => {
    const isDesktopMouse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!isDesktopMouse && !isEditableNode(e.target)) {
      e.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
