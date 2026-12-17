import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, StateEffect, StateField } from '@codemirror/state';
import {
  crosshairCursor,
  Decoration,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  WidgetType,
  type DecorationSet,
} from '@codemirror/view';

export interface EditorSelection {
  anchor: number;
  head: number;
  scrollTop: number;
}

/** What the app may ask of the code editor without knowing how it is built. */
export interface CodeEditorHandle {
  /**
   * Puts a block (an image reference, a table) on its own lines at the caret
   * and returns where it starts. `caretOffset` is counted from that start.
   */
  insertBlock: (markdown: string, caretOffset?: number) => number | null;
  /** Replaces the whole document and puts the caret at `caret`, in one edit. */
  applyText: (text: string, caret: number) => void;
  /** Replaces the selection with plain text, leaving the caret after it. */
  insertText: (text: string) => void;
  focus: () => void;
}

/** A line that is nothing but a reference to a stored image. */
const IMAGE_LINE = /^!\[([^\]]*)\]\(attachment:([A-Za-z0-9]{10,40})\)$/;

/**
 * An image reference drawn as the picture itself, until the caret enters the
 * line, which brings the source back for editing or deleting. The plain editor
 * is a source view, but an image cannot be read as text at all.
 */
class ImageWidget extends WidgetType {
  constructor(
    readonly from: number,
    readonly to: number,
    readonly url: string | null,
    readonly alt: string,
  ) {
    super();
  }

  override eq(other: ImageWidget): boolean {
    return other.from === this.from && other.to === this.to && other.url === this.url && other.alt === this.alt;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'noto-code-image';
    wrap.title = this.alt;
    if (!this.url) {
      wrap.dataset.missing = '1';
      wrap.textContent = this.alt || 'image';
      return wrap;
    }
    const img = document.createElement('img');
    img.src = this.url;
    img.alt = this.alt;
    img.loading = 'lazy';
    wrap.append(img);
    // Pressing the picture puts the caret on its line, so the source comes back
    // and the reference can be edited or removed with the keyboard.
    wrap.addEventListener('mousedown', (event) => {
      event.preventDefault();
      view.dispatch({ selection: { anchor: Math.min(this.from + 1, this.to) }, scrollIntoView: true });
      view.focus();
    });
    return wrap;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/** Asks the image decorations to be rebuilt without the document changing. */
const refreshImages = StateEffect.define<null>();

/**
 * The decorations that draw image references. A block decoration has to come
 * from a state field, not a view plugin, so this is recomputed from the
 * document and the selection whenever either changes.
 */
function imageDecorations(
  state: EditorState,
  lookup: ((id: string) => string | null) | undefined,
): DecorationSet {
  if (!lookup) return Decoration.none;
  const ranges = [];
  const selection = state.selection.main;
  for (let index = 1; index <= state.doc.lines; index += 1) {
    const line = state.doc.line(index);
    if (!line.text.includes('attachment:')) continue;
    const match = IMAGE_LINE.exec(line.text);
    if (!match) continue;
    if (selection.to >= line.from && selection.from <= line.to) continue;
    ranges.push(
      Decoration.replace({
        widget: new ImageWidget(line.from, line.to, lookup(match[2] ?? ''), match[1] ?? ''),
        block: true,
      }).range(line.from, line.to),
    );
  }
  return Decoration.set(ranges, true);
}

const imagePreview = (resolve: () => ((id: string) => string | null) | undefined) =>
  StateField.define<DecorationSet>({
    create: (state) => imageDecorations(state, resolve()),
    update: (decorations, transaction) => {
      const refreshed = transaction.effects.some((effect) => effect.is(refreshImages));
      if (!transaction.docChanged && !transaction.selection && !refreshed) return decorations;
      return imageDecorations(transaction.state, resolve());
    },
    provide: (field) => [
      EditorView.decorations.from(field),
      EditorView.atomicRanges.of((view) => view.state.field(field, false) ?? Decoration.none),
    ],
  });

export interface CodeEditorProps {
  /** Changes when the reader zooms; the caret stays in view. */
  textZoom?: number;
  value: string;
  onChange: (value: string) => void;
  dir: 'ltr' | 'rtl';
  dark: boolean;
  wordWrap: boolean;
  ariaLabel?: string;
  initialSelection?: { anchor: number; head: number } | null;
  initialScrollTop?: number;
  onCursorChange?: (selection: EditorSelection) => void;
  /** Turns an attachment id into a URL the editor may draw, or null. */
  resolveAttachment?: (attachmentId: string) => string | null;
  /** Bumped by the app when a stored image's URL becomes available. */
  mediaVersion?: number;
  ref?: Ref<CodeEditorHandle>;
}

const themeFor = (dark: boolean) =>
  EditorView.theme(
    {
      '&': {
        height: '100%',
        fontSize: 'var(--noto-doc-size, 14px)',
        backgroundColor: 'transparent',
        color: 'var(--noto-doc-color, var(--noto-text))',
      },
      '.cm-scroller': {
        fontFamily: 'var(--noto-doc-font, var(--noto-mono))',
        lineHeight: 'var(--noto-doc-line, 1.7)',
        paddingBlock: '12px',
      },
      '.cm-content': { caretColor: 'var(--noto-accent)', paddingBlock: '4px', paddingInline: '10px' },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        color: 'var(--noto-text-dim)',
        border: 'none',
      },
      '.cm-activeLine': { backgroundColor: dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.035)' },
      '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--noto-text)' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: dark ? 'rgba(96,165,250,0.35)' : 'rgba(37,99,235,0.22)',
      },
      '.cm-cursor': { borderLeftColor: 'var(--noto-accent)' },
      '.cm-selectionMatch': { backgroundColor: dark ? 'rgba(250,204,21,0.18)' : 'rgba(250,204,21,0.35)' },
    },
    { dark },
  );

/**
 * CodeMirror 6 host for plain and code documents. Controlled from React:
 * the value flows in, edits flow out, and the cursor and scroll position are
 * reported so the tab engine can restore them.
 */
export function CodeEditor(props: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(props.onChange);
  const onCursorRef = useRef(props.onCursorChange);
  const resolveRef = useRef(props.resolveAttachment);
  onChangeRef.current = props.onChange;
  onCursorRef.current = props.onCursorChange;
  resolveRef.current = props.resolveAttachment;

  const themeCompartment = useRef(new Compartment());
  const wrapCompartment = useRef(new Compartment());
  const dirCompartment = useRef(new Compartment());
  const initial = useRef({
    selection: props.initialSelection ?? null,
    scrollTop: props.initialScrollTop ?? 0,
    value: props.value,
    dir: props.dir,
    dark: props.dark,
    wordWrap: props.wordWrap,
    ariaLabel: props.ariaLabel,
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const state = EditorState.create({
      doc: initial.current.value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        rectangularSelection(),
        crosshairCursor(),
        bracketMatching(),
        indentOnInput(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        highlightSelectionMatches(),
        imagePreview(() => resolveRef.current),
        EditorView.domEventHandlers({
          // Right-clicking a spot acts on that spot: the app's menu asks the
          // editor what is under the caret, so the caret moves there first.
          contextmenu: (event, view) => {
            const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (position !== null) view.dispatch({ selection: { anchor: position } });
            return false;
          },
        }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, ...foldKeymap, indentWithTab]),
        wrapCompartment.current.of(initial.current.wordWrap ? EditorView.lineWrapping : []),
        themeCompartment.current.of(themeFor(initial.current.dark)),
        dirCompartment.current.of(
          EditorView.contentAttributes.of({
            dir: initial.current.dir,
            'aria-label': initial.current.ariaLabel ?? 'Document text',
            spellcheck: 'false',
          }),
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current(update.state.doc.toString());
          if (update.docChanged || update.selectionSet) {
            const selection = update.state.selection.main;
            onCursorRef.current?.({
              anchor: selection.anchor,
              head: selection.head,
              scrollTop: update.view.scrollDOM.scrollTop,
            });
          }
        }),
      ],
    });
    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    const restore = initial.current.selection;
    if (restore) {
      const max = view.state.doc.length;
      view.dispatch({
        selection: { anchor: Math.min(restore.anchor, max), head: Math.min(restore.head, max) },
      });
      view.scrollDOM.scrollTop = initial.current.scrollTop;
    }
    view.focus();
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useImperativeHandle(
    props.ref,
    () => ({
      insertBlock: (markdown: string, caretOffset?: number) => {
        const view = viewRef.current;
        if (!view) return null;
        const head = view.state.selection.main.head;
        const line = view.state.doc.lineAt(head);
        const empty = line.text.trim().length === 0;
        const insert = `${empty ? '' : '\n'}${markdown}\n`;
        const from = empty ? line.from : line.to;
        const caret = from + (caretOffset ?? insert.length);
        view.dispatch({
          changes: { from, insert },
          selection: { anchor: Math.min(from + insert.length, caret) },
          scrollIntoView: true,
        });
        view.focus();
        return from;
      },
      applyText: (text: string, caret: number) => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          selection: { anchor: Math.max(0, Math.min(caret, text.length)) },
          scrollIntoView: true,
        });
        view.focus();
      },
      insertText: (text: string) => {
        const view = viewRef.current;
        if (!view) return;
        const selection = view.state.selection.main;
        view.dispatch({
          changes: { from: selection.from, to: selection.to, insert: text },
          selection: { anchor: selection.from + text.length },
          scrollIntoView: true,
        });
        view.focus();
      },
      focus: () => viewRef.current?.focus(),
    }),
    [],
  );

  // The bytes arrive from the store after the document does, so the pictures are
  // redrawn when they land instead of waiting for the next keystroke.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: refreshImages.of(null) });
  }, [props.mediaVersion]);

  // A text-size change reflows every line; keep the caret where the person left it.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'nearest' }) });
  }, [props.textZoom]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === props.value) return;
    const selection = view.state.selection.main;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: props.value },
      selection: {
        anchor: Math.min(selection.anchor, props.value.length),
        head: Math.min(selection.head, props.value.length),
      },
    });
  }, [props.value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: themeCompartment.current.reconfigure(themeFor(props.dark)) });
  }, [props.dark]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wrapCompartment.current.reconfigure(props.wordWrap ? EditorView.lineWrapping : []),
    });
  }, [props.wordWrap]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: dirCompartment.current.reconfigure(
        EditorView.contentAttributes.of({
          dir: props.dir,
          'aria-label': props.ariaLabel ?? 'Document text',
          spellcheck: 'false',
        }),
      ),
    });
  }, [props.dir, props.ariaLabel]);

  return <div className="noto-code-editor" ref={hostRef} />;
}
