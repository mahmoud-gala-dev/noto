import { describe, expect, it } from 'vitest';
import { resolveShortcut } from '../src/index.js';

describe('keyboard shortcuts', () => {
  it('matches on the physical key, so an Arabic layout still zooms', () => {
    // On an Arabic layout these keys type Arabic characters; the code does not change.
    expect(resolveShortcut({ code: 'Equal', key: '=', ctrl: true })).toEqual({ action: 'view.zoomIn' });
    expect(resolveShortcut({ code: 'Equal', key: 'ِ', ctrl: true })).toEqual({ action: 'view.zoomIn' });
    expect(resolveShortcut({ code: 'Minus', key: '-', ctrl: true })).toEqual({ action: 'view.zoomOut' });
    expect(resolveShortcut({ code: 'Digit0', key: '0', ctrl: true })).toEqual({ action: 'view.zoomReset' });
  });

  it('accepts the numeric keypad', () => {
    expect(resolveShortcut({ code: 'NumpadAdd', ctrl: true })).toEqual({ action: 'view.zoomIn' });
    expect(resolveShortcut({ code: 'NumpadSubtract', ctrl: true })).toEqual({ action: 'view.zoomOut' });
    expect(resolveShortcut({ code: 'Numpad0', ctrl: true })).toEqual({ action: 'view.zoomReset' });
  });

  it('treats Command on a Mac as Ctrl', () => {
    expect(resolveShortcut({ code: 'Equal', meta: true })).toEqual({ action: 'view.zoomIn' });
    expect(resolveShortcut({ code: 'KeyS', meta: true })).toEqual({ action: 'document.save' });
  });

  it('offers Alt alternates for the combinations a browser takes', () => {
    expect(resolveShortcut({ code: 'KeyT', alt: true })).toEqual({ action: 'document.new' });
    expect(resolveShortcut({ code: 'KeyW', alt: true })).toEqual({ action: 'document.close' });
    expect(resolveShortcut({ code: 'Tab', alt: true })).toEqual({ action: 'tab.next' });
    expect(resolveShortcut({ code: 'Tab', alt: true, shift: true })).toEqual({ action: 'tab.previous' });
    expect(resolveShortcut({ code: 'Digit3', alt: true })).toEqual({ action: 'tab.select', index: 3 });
  });

  it('keeps the controls a person reaches while writing', () => {
    expect(resolveShortcut({ code: 'KeyA', alt: true })).toEqual({ action: 'view.quick' });
    expect(resolveShortcut({ code: 'KeyR', alt: true })).toEqual({ action: 'view.direction' });
    expect(resolveShortcut({ code: 'KeyB', alt: true })).toEqual({ action: 'view.sidebar' });
    expect(resolveShortcut({ code: 'KeyT', ctrl: true, shift: true })).toEqual({ action: 'document.reopen' });
  });

  it('does nothing without a modifier, or for a key it does not own', () => {
    expect(resolveShortcut({ code: 'Equal' })).toBeNull();
    expect(resolveShortcut({ code: 'KeyQ', ctrl: true })).toBeNull();
    expect(resolveShortcut({ code: 'KeyZ', alt: true })).toBeNull();
  });
});
