import type { Locale, Translator } from '@noto/i18n';
import {
  BACKGROUND_PRESETS,
  FONT_GROUPS,
  HEADING_LEVELS,
  fontStack,
  type ElementFonts,
  type HeadingLevel,
  type Background,
  type BackgroundPreset,
  type Typography,
  type TypographyLayer,
} from '@noto/core';

export interface AppearancePanelProps {
  t: Translator;
  locale: Locale;
  background: Background;
  typography: Typography;
  contrast: { ratio: number; requestedColorRejected: boolean };
  onChangeBackground: (background: Background) => void;
  onChangeTypography: (patch: TypographyLayer) => void;
  /** The face of one element: the paragraph, or a heading level. */
  elementFonts: ElementFonts;
  onChangeElementFont: (element: 'paragraph' | HeadingLevel, family: string | null) => void;
  onReset: () => void;
  onClose: () => void;
}

/** One picker for body, headings and code: the bundled faces, grouped, each
 *  option drawn in its own typeface so the choice is visible before it is made. */
function FontSelect(props: {
  t: Translator;
  label: string;
  value: string | null;
  onChange: (family: string) => void;
}) {
  return (
    <label className="noto-appearance-row">
      <span>{props.label}</span>
      <select
        className="noto-appearance-select"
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

const WEIGHTS = [300, 400, 500, 600, 700] as const;
const ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;
const OPACITY_OF = (background: Background): number =>
  background.kind === 'inherit' ? 1 : background.opacity;
const COLOR_OF = (background: Background): string => {
  if (background.kind === 'solid') return background.color;
  if (background.kind === 'gradient') return background.from;
  if (background.kind === 'preset') {
    const preset = BACKGROUND_PRESETS[background.presetId];
    return preset.color ?? preset.from ?? '#ffffff';
  }
  return '#ffffff';
};

/**
 * The per-document appearance panel. Every control writes one field of the
 * document's preferences; nothing here is a global setting, and nothing here
 * accepts a CSS value.
 */
export function AppearancePanel(props: AppearancePanelProps) {
  const { t, background, typography } = props;
  const opacity = Math.round(OPACITY_OF(background) * 100);

  const withOpacity = (next: Background, percent: number): Background => {
    const value = Math.min(100, Math.max(0, percent)) / 100;
    if (next.kind === 'inherit') return next;
    return { ...next, opacity: value };
  };

  return (
    <aside className="noto-appearance" role="dialog" aria-label={t('appearance.title')} aria-modal="false">
      <header className="noto-appearance-head">
        <h2>{t('appearance.title')}</h2>
        <button type="button" className="noto-appearance-close" onClick={props.onClose} aria-label={t('appearance.done')}>
          &#215;
        </button>
      </header>

      <div className="noto-appearance-body">
        <section className="noto-appearance-section">
          <h3>{t('appearance.background')}</h3>
          <div className="noto-swatches">
            <button
              type="button"
              className={`noto-swatch noto-swatch-default ${background.kind === 'inherit' ? 'is-active' : ''}`}
              title={t('appearance.default')}
              aria-label={t('appearance.default')}
              aria-pressed={background.kind === 'inherit'}
              onClick={() => props.onChangeBackground({ kind: 'inherit' })}
            >
              A
            </button>
            {(Object.keys(BACKGROUND_PRESETS) as BackgroundPreset[]).map((id) => {
              const preset = BACKGROUND_PRESETS[id];
              const style =
                preset.kind === 'gradient'
                  ? { backgroundImage: `linear-gradient(${preset.angleDeg ?? 180}deg, ${preset.from}, ${preset.to})` }
                  : { backgroundColor: preset.color };
              const active = background.kind === 'preset' && background.presetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`noto-swatch ${active ? 'is-active' : ''}`}
                  style={style}
                  title={preset.label}
                  aria-label={preset.label}
                  aria-pressed={active}
                  data-preset={id}
                  onClick={() => props.onChangeBackground({ kind: 'preset', presetId: id, opacity: OPACITY_OF(background) })}
                />
              );
            })}
          </div>

          <label className="noto-appearance-row">
            <span>{t('appearance.custom')}</span>
            <input
              type="color"
              className="noto-appearance-color"
              value={COLOR_OF(background)}
              onChange={(event) =>
                props.onChangeBackground({ kind: 'solid', color: event.target.value, opacity: OPACITY_OF(background) })
              }
              aria-label={t('appearance.custom')}
            />
          </label>

          <label className="noto-appearance-row">
            <span>{t('appearance.opacity')}</span>
            <input
              type="range"
              className="noto-appearance-range"
              min={0}
              max={100}
              step={5}
              value={opacity}
              disabled={background.kind === 'inherit'}
              onChange={(event) => props.onChangeBackground(withOpacity(background, Number(event.target.value)))}
              aria-label={t('appearance.opacity')}
            />
            <output className="noto-appearance-value">{opacity}%</output>
          </label>
        </section>

        <section className="noto-appearance-section">
          <h3>{t('appearance.text')}</h3>
          <FontSelect
            t={t}
            label={t('appearance.font')}
            value={typography.fontFamily}
            onChange={(family) => props.onChangeTypography({ fontFamily: family })}
          />
          <FontSelect
            t={t}
            label={t('appearance.headingFont')}
            value={typography.headingFontFamily}
            onChange={(family) => props.onChangeTypography({ headingFontFamily: family })}
          />
          <FontSelect
            t={t}
            label={t('appearance.codeFont')}
            value={typography.codeFontFamily}
            onChange={(family) => props.onChangeTypography({ codeFontFamily: family })}
          />

          <h4 className="noto-appearance-subhead">{t('appearance.elementFonts')}</h4>
          <p className="noto-appearance-hint">{t('appearance.elementFontsHint')}</p>
          <FontSelect
            t={t}
            label={t('appearance.paragraphFont')}
            value={props.elementFonts.paragraph}
            onChange={(family) => props.onChangeElementFont('paragraph', family)}
          />
          {HEADING_LEVELS.map((level) => (
            <FontSelect
              key={level}
              t={t}
              label={t('appearance.headingLevelFont', { level: level.slice(1) })}
              value={props.elementFonts.headings[level]}
              onChange={(family) => props.onChangeElementFont(level, family)}
            />
          ))}

          <label className="noto-appearance-row">
            <span>{t('appearance.size')}</span>
            <input
              type="range"
              className="noto-appearance-range"
              min={12}
              max={32}
              step={1}
              value={typography.fontSizePx ?? 15}
              onChange={(event) => props.onChangeTypography({ fontSizePx: Number(event.target.value) })}
              aria-label={t('appearance.size')}
            />
            <output className="noto-appearance-value">{typography.fontSizePx ?? 15}px</output>
          </label>

          <label className="noto-appearance-row">
            <span>{t('appearance.weight')}</span>
            <select
              className="noto-appearance-select"
              value={String(typography.fontWeight ?? 400)}
              onChange={(event) => props.onChangeTypography({ fontWeight: Number(event.target.value) as 300 })}
              aria-label={t('appearance.weight')}
            >
              {WEIGHTS.map((weight) => (
                <option key={weight} value={weight}>
                  {t(`appearance.weight.${weight}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="noto-appearance-row">
            <span>{t('appearance.lineHeight')}</span>
            <input
              type="range"
              className="noto-appearance-range"
              min={1.2}
              max={2.2}
              step={0.05}
              value={typography.lineHeight ?? 1.7}
              onChange={(event) => props.onChangeTypography({ lineHeight: Number(event.target.value) })}
              aria-label={t('appearance.lineHeight')}
            />
            <output className="noto-appearance-value">{(typography.lineHeight ?? 1.7).toFixed(2)}</output>
          </label>

          <div className="noto-appearance-row">
            <span>{t('appearance.align')}</span>
            <div className="noto-align-group" role="group" aria-label={t('appearance.align')}>
              {ALIGNMENTS.map((align) => (
                <button
                  key={align}
                  type="button"
                  className={`noto-align ${typography.textAlign === align ? 'is-active' : ''}`}
                  aria-pressed={typography.textAlign === align}
                  data-align={align}
                  title={t(`appearance.align.${align}`)}
                  onClick={() => props.onChangeTypography({ textAlign: align })}
                >
                  {t(`appearance.align.${align}`)}
                </button>
              ))}
            </div>
          </div>

          <label className="noto-appearance-row">
            <span>{t('appearance.color')}</span>
            <input
              type="color"
              className="noto-appearance-color"
              value={typography.fontColor ?? '#111111'}
              onChange={(event) => props.onChangeTypography({ fontColor: event.target.value })}
              aria-label={t('appearance.color')}
            />
            <button type="button" className="noto-appearance-auto" onClick={() => props.onChangeTypography({ fontColor: null })}>
              {t('appearance.auto')}
            </button>
          </label>

          {props.contrast.requestedColorRejected && (
            <p className="noto-appearance-warning" role="status">
              {t('appearance.contrast', { ratio: props.contrast.ratio.toFixed(1) })}
            </p>
          )}
        </section>
      </div>

      <footer className="noto-appearance-foot">
        <button type="button" className="noto-ghost" onClick={props.onReset}>
          {t('appearance.reset')}
        </button>
        <button type="button" className="noto-primary" onClick={props.onClose}>
          {t('appearance.done')}
        </button>
      </footer>
    </aside>
  );
}
