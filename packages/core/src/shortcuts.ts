/**
 * One table for every keyboard shortcut.
 *
 * The match is on `code` (the physical key) rather than `key` (the character),
 * so an Arabic keyboard layout produces the same shortcuts as an English one.
 * Alt combinations exist because a browser takes Ctrl+T, Ctrl+W and Ctrl+Tab
 * for its own tabs before the page ever sees them.
 */

export type ShortcutAction =
  | 'document.new'
  | 'document.reopen'
  | 'document.close'
  | 'document.save'
  | 'document.pin'
  | 'tab.next'
  | 'tab.previous'
  | 'tab.select'
  | 'view.zoomIn'
  | 'view.zoomOut'
  | 'view.zoomReset'
  | 'view.quick'
  | 'view.direction'
  | 'view.sidebar';

export interface ShortcutInput {
  code: string;
  key?: string;
  ctrl?: boolean;
  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
}

export interface ShortcutHit {
  action: ShortcutAction;
  index?: number;
}

const digitIndex = (code: string): number | null => {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return match ? Number(match[1]) : null;
};

export function resolveShortcut(input: ShortcutInput): ShortcutHit | null {
  const ctrl = Boolean(input.ctrl || input.meta);
  const alt = Boolean(input.alt) && !ctrl;
  const shift = Boolean(input.shift);
  const code = input.code;

  if (alt) {
    if (code === 'KeyT') return { action: shift ? 'document.reopen' : 'document.new' };
    if (code === 'KeyW') return { action: 'document.close' };
    if (code === 'KeyS') return { action: 'document.save' };
    if (code === 'KeyA') return { action: 'view.quick' };
    if (code === 'KeyR') return { action: 'view.direction' };
    if (code === 'KeyB') return { action: 'view.sidebar' };
    if (code === 'Tab') return { action: shift ? 'tab.previous' : 'tab.next' };
    const index = digitIndex(code);
    if (index !== null) return { action: 'tab.select', index };
    return null;
  }

  if (!ctrl) return null;

  if (code === 'Equal' || code === 'NumpadAdd') return { action: 'view.zoomIn' };
  if (code === 'Minus' || code === 'NumpadSubtract') return { action: 'view.zoomOut' };
  if (code === 'Digit0' || code === 'Numpad0') return { action: 'view.zoomReset' };
  if (code === 'KeyT') return { action: shift ? 'document.reopen' : 'document.new' };
  if (code === 'KeyS') return { action: 'document.save' };
  if (code === 'KeyW') return { action: 'document.close' };
  if (code === 'KeyP' && shift) return { action: 'document.pin' };
  if (code === 'Tab') return { action: shift ? 'tab.previous' : 'tab.next' };
  const index = digitIndex(code);
  if (index !== null) return { action: 'tab.select', index };
  return null;
}
