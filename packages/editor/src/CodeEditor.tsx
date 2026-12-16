import { useEffect, useRef } from 'react';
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
import { Compartment, EditorState } from '@codemirror/state';
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';

export interface EditorSelection {
  anchor: number;
  head: number;
  scrollTop: number;
}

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
  onChangeRef.current = props.onChange;
  onCursorRef.current = props.onCursorChange;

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
    view.dispatch({ changes: { from: 0, to: current.length, insert: props.value } });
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
