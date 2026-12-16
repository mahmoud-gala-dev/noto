import { useEffect, useRef, useState } from 'react';
import type { Translator } from '@noto/i18n';
import { FONT_GROUPS, fontStack, type Typography, type TypographyLayer } from '@noto/core';

export type ThemeChoice = 'light' | 'dark' | 'system';
export type DirectionChoice = 'auto' | 'ltr' | 'rtl';

export interface QuickControlsProps {
  t: Translator;
  typography: Typography;
  onChangeTypography: (patch: TypographyLayer) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  dirOverride: DirectionChoice;
  onSetDirection: (value: DirectionChoice) => void;
  theme: ThemeChoice;
  onSetTheme: (value: ThemeChoice) => void;
  /** Bumped by a shortcut to open the popover from the keyboard. */
  openRequest?: number;
}

function FamilyPicker(props: {
  t: Translator;
  label: string;
  value: string | null;
  onChange: (family: string) => void;
}) {
  return (
    <label className="noto-quick-row">
      <span className="noto-quick-label">{props.label}</span>
      <select
        className="noto-quick-select"
        value={props.value ?? 'System'}
        onChange={(event) => props.onChange(event.target.value)}
        aria-label={props.label}
      >
        {FONT_GROUPS.map((group) => (
          <optgroup key={group.id} label={props.t(`appearance.group.${group.id}`)}>
            {group.families.map((family) => (
              <option key={family} value={family} style={{ fontFamily: fontStack(family) }}>
                {family}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/**
 * The quick controls: the handful of things worth reaching without opening a
 * panel — the three faces, the size, the line height, the zoom, the direction
 * and the theme. One popover from the status bar, keyboard reachable.
 */
export function QuickControls(props: QuickControlsProps) {
  const { t, typography } = props;
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (props.openRequest) setOpen(true);
  }, [props.openRequest]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="noto-quick" ref={boxRef}>
      <button
        type="button"
        className="noto-quick-toggle"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={t('quick.title')}
      >
        <span aria-hidden="true">Aa</span>
        <span className="noto-quick-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="noto-quick-panel" role="dialog" aria-label={t('quick.title')}>
          <div className="noto-quick-head">
            <span>{t('quick.title')}</span>
            <button type="button" onClick={() => setOpen(false)} aria-label={t('action.close')}>
              &#215;
            </button>
          </div>

          <FamilyPicker
            t={t}
            label={t('appearance.font')}
            value={typography.fontFamily}
            onChange={(family) => props.onChangeTypography({ fontFamily: family })}
          />
          <FamilyPicker
            t={t}
            label={t('appearance.headingFont')}
            value={typography.headingFontFamily}
            onChange={(family) => props.onChangeTypography({ headingFontFamily: family })}
          />
          <FamilyPicker
            t={t}
            label={t('appearance.codeFont')}
            value={typography.codeFontFamily}
            onChange={(family) => props.onChangeTypography({ codeFontFamily: family })}
          />

          <label className="noto-quick-row">
            <span className="noto-quick-label">{t('appearance.size')}</span>
            <input
              type="range"
              min={12}
              max={32}
              step={1}
              value={typography.fontSizePx ?? 15}
              onChange={(event) => props.onChangeTypography({ fontSizePx: Number(event.target.value) })}
              aria-label={t('appearance.size')}
            />
            <output className="noto-quick-value">{typography.fontSizePx ?? 15}px</output>
          </label>

          <label className="noto-quick-row">
            <span className="noto-quick-label">{t('appearance.lineHeight')}</span>
            <input
              type="range"
              min={1.2}
              max={2.4}
              step={0.05}
              value={typography.lineHeight ?? 1.7}
              onChange={(event) => props.onChangeTypography({ lineHeight: Number(event.target.value) })}
              aria-label={t('appearance.lineHeight')}
            />
            <output className="noto-quick-value">{(typography.lineHeight ?? 1.7).toFixed(2)}</output>
          </label>

          <div className="noto-quick-row">
            <span className="noto-quick-label">{t('quick.zoom')}</span>
            <div className="noto-quick-segmented">
              <button type="button" onClick={props.onZoomOut} aria-label={t('action.zoomOut')}>
                &#8722;
              </button>
              <button type="button" onClick={props.onZoomReset} title={t('action.zoomReset')}>
                {Math.round(props.zoom * 100)}%
              </button>
              <button type="button" onClick={props.onZoomIn} aria-label={t('action.zoomIn')}>
                +
              </button>
            </div>
          </div>

          <div className="noto-quick-row">
            <span className="noto-quick-label">{t('action.direction')}</span>
            <div className="noto-quick-segmented">
              {(['auto', 'ltr', 'rtl'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={props.dirOverride === value}
                  onClick={() => props.onSetDirection(value)}
                >
                  {value === 'auto' ? t('quick.dirAuto') : value.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="noto-quick-row">
            <span className="noto-quick-label">{t('action.theme')}</span>
            <div className="noto-quick-segmented">
              {(['light', 'dark', 'system'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={props.theme === value}
                  onClick={() => props.onSetTheme(value)}
                >
                  {t(`theme.${value}`)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
