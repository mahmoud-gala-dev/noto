import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import {
  findTableBlocks,
  findTaskLines,
  formatTable,
  IMAGE_REFERENCE,
  IMAGE_WIDTH_CHOICES,
  nextTaskLine,
  parseImageMeta,
  tableBlockAt,
  withImageMeta,
  type ImageAlign,
  type ImageMeta,
} from '@noto/core';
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
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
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
  /** Selects a hit, scrolls it into view and marks it for a moment. */
  reveal: (from: number, to: number) => void;
  focus: () => void;
}

/** A line that is nothing but a reference to a stored image. */
const IMAGE_LINE = IMAGE_REFERENCE;

/**
 * An image reference drawn as the picture itself, until the caret enters the
 * line, which brings the source back for editing or deleting. The plain editor
 * is a source view, but an image cannot be read as text at all.
 *
 * The strip on the picture sets how wide it is and where it lines up. Both are
 * written into the reference's own title, so the note stays one line of
 * markdown and the rich view reads the same settings.
 */
class ImageWidget extends WidgetType {
  constructor(
    readonly from: number,
    readonly to: number,
    readonly url: string | null,
    readonly alt: string,
    readonly markdown: string,
    readonly meta: ImageMeta,
  ) {
    super();
  }

  override eq(other: ImageWidget): boolean {
    return (
      other.from === this.from &&
      other.to === this.to &&
      other.url === this.url &&
      other.alt === this.alt &&
      other.markdown === this.markdown &&
      other.meta.width === this.meta.width &&
      other.meta.align === this.meta.align
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'noto-code-image';
    wrap.title = this.alt;
    wrap.dataset.align = this.meta.align ?? 'start';
    if (!this.url) {
      wrap.dataset.missing = '1';
      wrap.textContent = this.alt || 'image';
      return wrap;
    }
    const img = document.createElement('img');
    img.src = this.url;
    img.alt = this.alt;
    img.loading = 'lazy';
    if (this.meta.width) img.style.width = `${this.meta.width}%`;
    wrap.append(img);

    const apply = (patch: Partial<ImageMeta>) => {
      const next = withImageMeta(this.markdown, patch);
      if (next === this.markdown) return;
      view.dispatch({ changes: { from: this.from, to: this.to, insert: next } });
    };

    const bar = document.createElement('div');
    bar.className = 'noto-code-image-bar';
    const button = (label: string, title: string, active: boolean, run: () => void) => {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'noto-code-image-button';
      control.textContent = label;
      control.title = title;
      control.setAttribute('aria-label', title);
      control.dataset.active = active ? '1' : '0';
      control.addEventListener('mousedown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        run();
      });
      bar.append(control);
    };

    for (const width of IMAGE_WIDTH_CHOICES) {
      button(`${width}%`, `${width}%`, this.meta.width === width, () =>
        apply({ width: this.meta.width === width ? null : width }),
      );
    }
    const aligns: Array<[ImageAlign, string, string]> = [
      ['start', '⇤', 'Line up with the text'],
      ['center', '↔', 'Centre'],
      ['end', '⇥', 'Line up with the far edge'],
    ];
    for (const [align, glyph, title] of aligns) {
      button(glyph, title, this.meta.align === align, () =>
        apply({ align: this.meta.align === align ? null : align }),
      );
    }
    wrap.append(bar);

    // Pressing the picture puts the caret on its line, so the source comes back
    // and the reference can be edited or removed with the keyboard.
    img.addEventListener('mousedown', (event) => {
      event.preventDefault();
      view.dispatch({ selection: { anchor: Math.min(this.from + 1, this.to) }, scrollIntoView: true });
      view.focus();
    });
    wrap.addEventListener('mousedown', (event) => {
      if (event.button !== 0) {
        view.dispatch({ selection: { anchor: Math.min(this.from + 1, this.to) } });
        view.focus();
      }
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
/**
 * A class on every heading line, so each level can carry its own face without
 * the editor having to know which fonts exist.
 */
function headingLines(view: EditorView): DecorationSet {
  const ranges = [];
  for (const { from, to } of view.visibleRanges) {
    let position = from;
    while (position <= to) {
      const line = view.state.doc.lineAt(position);
      const match = /^\s{0,3}(#{1,6})\s+\S/.exec(line.text);
      if (match) {
        ranges.push(Decoration.line({ class: `noto-md-h${match[1].length}` }).range(line.from));
      }
      if (line.to >= to) break;
      position = line.to + 1;
    }
  }
  return Decoration.set(ranges, true);
}

const headingLinePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = headingLines(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = headingLines(update.view);
    }
  },
  { decorations: (value) => value.decorations },
);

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
        widget: new ImageWidget(
          line.from,
          line.to,
          lookup(match[2] ?? ''),
          match[1] ?? '',
          line.text,
          parseImageMeta(match[3]),
        ),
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

/** How long a finished row waits before the table draws itself. */
const SETTLE_MS = 650;

const sameRows = (a: readonly string[][], b: readonly string[][]): boolean =>
  a.length === b.length && a.every((cells, index) => (b[index] ?? []).join('\u0000') === cells.join('\u0000'));

/**
 * A table block drawn as the table itself: borders, a header row, and a field
 * in every cell, empty ones included. The source comes back when the caret
 * enters the block, which is how a table is edited as text.
 *
 * A cell is a real input, not an editable box: the widget sits inside the
 * editor's content, where a plain editable region would read as a change to
 * the document on every keystroke. The block is written back once, when the
 * person leaves the table.
 */
class TableWidget extends WidgetType {
  constructor(
    readonly from: number,
    readonly to: number,
    readonly rows: string[][],
    readonly sourceLabel: string,
  ) {
    super();
  }

  override eq(other: TableWidget): boolean {
    return (
      other.from === this.from &&
      other.to === this.to &&
      other.sourceLabel === this.sourceLabel &&
      sameRows(other.rows, this.rows)
    );
  }

  /** Typing in a cell belongs to the cell, not to the document. */
  ignoreMutation(): boolean {
    return true;
  }

  override toDOM(view: EditorView): HTMLElement {
    const width = Math.max(1, ...this.rows.map((cells) => cells.length));
    const grid = this.rows.map((cells) =>
      Array.from({ length: width }, (_unused, index) => cells[index] ?? ''),
    );
    const original = grid.map((cells) => [...cells]);
    const inputs: HTMLInputElement[][] = [];

    const wrap = document.createElement('div');
    wrap.className = 'noto-code-table';
    wrap.setAttribute('role', 'group');

    const table = document.createElement('table');
    const head = document.createElement('thead');
    const body = document.createElement('tbody');
    table.append(head, body);
    wrap.append(table);

    const readGrid = (): string[][] => grid.map((cells) => cells.map((value) => value.trim()));
    const isDirty = (next: string[][]): boolean =>
      next.some((cells, row) => cells.some((value, column) => value !== (original[row]?.[column] ?? '')));

    /** Writes the block back. `caret` says where the person goes next. */
    const commit = (caret?: 'after' | 'start') => {
      const next = readGrid();
      const text = view.state.doc.toString();
      let insert = isDirty(next) ? formatTable(next) : text.slice(this.from, this.to);
      const tail = text.slice(this.to);
      const needsNewline = caret === 'after' && !tail.startsWith('\n');
      if (needsNewline) insert += '\n';
      const anchor =
        caret === 'start'
          ? this.from
          : caret === 'after'
            ? this.from + insert.length + (needsNewline ? 0 : 1)
            : view.state.selection.main.head;
      view.dispatch({
        changes: { from: this.from, to: this.to, insert },
        selection: { anchor },
        scrollIntoView: caret === 'after',
      });
      if (caret) view.focus();
    };

    const focusCell = (row: number, column: number, select: boolean) => {
      const input = inputs[row]?.[column];
      if (!input) return;
      input.focus();
      if (select) input.select();
    };

    const wire = (input: HTMLInputElement, rowIndex: number, column: number) => {
      input.className = 'noto-code-cell';
      input.type = 'text';
      input.dir = 'auto';
      input.spellcheck = false;
      input.dataset.row = String(rowIndex);
      input.dataset.column = String(column);
      input.setAttribute('aria-label', `${rowIndex + 1}:${column + 1}`);
      input.addEventListener('input', () => {
        (grid[Number(input.dataset.row)] as string[])[Number(input.dataset.column)] = input.value;
      });
    };

    const addRow = () => {
      const row = document.createElement('tr');
      const cells: HTMLInputElement[] = [];
      const values: string[] = [];
      for (let column = 0; column < width; column += 1) {
        const cell = document.createElement('td');
        const input = document.createElement('input');
        wire(input, grid.length, column);
        cell.append(input);
        row.append(cell);
        cells.push(input);
        values.push('');
      }
      body.append(row);
      inputs.push(cells);
      grid.push(values);
    };

    const buildRow = (rowIndex: number, parent: HTMLElement) => {
      const row = document.createElement('tr');
      const cells: HTMLInputElement[] = [];
      for (let column = 0; column < width; column += 1) {
        const cell = document.createElement(rowIndex === 0 ? 'th' : 'td');
        const input = document.createElement('input');
        wire(input, rowIndex, column);
        input.value = grid[rowIndex]?.[column] ?? '';
        cell.append(input);
        row.append(cell);
        cells.push(input);
      }
      inputs[rowIndex] = cells;
      parent.append(row);
    };

    grid.forEach((_cells, rowIndex) => buildRow(rowIndex, rowIndex === 0 ? head : body));

    // The keyboard stays in the table until the person leaves it: Tab walks the
    // cells, Enter goes down a row, and the last cell hands the caret back to
    // the document so writing continues under the table.
    wrap.addEventListener('keydown', (event) => {
      event.stopPropagation();
      const input = event.target as HTMLInputElement | null;
      const row = Number(input?.dataset.row ?? '-1');
      const column = Number(input?.dataset.column ?? '-1');
      if (event.key === 'Escape') {
        event.preventDefault();
        grid.forEach((cells, rowIndex) =>
          cells.forEach((_value, columnIndex) => {
            (grid[rowIndex] as string[])[columnIndex] = original[rowIndex]?.[columnIndex] ?? '';
          }),
        );
        commit('after');
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (row < grid.length - 1) focusCell(row + 1, column, true);
        else commit('after');
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        const index = row * width + column + (event.shiftKey ? -1 : 1);
        if (index >= 0 && index < grid.length * width) {
          focusCell(Math.floor(index / width), index % width, true);
        } else if (!event.shiftKey) {
          addRow();
          focusCell(grid.length - 1, 0, true);
        } else {
          focusCell(0, 0, true);
        }
      }
    });

    // A press in a cell must not move the editor's own caret, and a press on
    // the table's edges must not either. A right press is about this table, so
    // it puts the caret in the block first: the source comes back and the
    // table actions in the menu apply to the table that was pressed.
    wrap.addEventListener('mousedown', (event) => {
      if (event.button !== 0) {
        view.dispatch({ selection: { anchor: Math.min(this.from + 1, this.to) } });
        view.focus();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT') {
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    });

    wrap.addEventListener('focusout', (event) => {
      const next = (event as FocusEvent).relatedTarget as Node | null;
      if (next && wrap.contains(next)) return;
      // The block is rebuilt as the caret leaves it, so this write waits for the
      // editor to finish the change that removed the field.
      window.setTimeout(() => {
        if (wrap.isConnected) commit();
      }, 0);
    });

    const source = document.createElement('button');
    source.type = 'button';
    source.className = 'noto-code-table-source';
    source.title = this.sourceLabel;
    source.setAttribute('aria-label', this.sourceLabel);
    source.textContent = '</>';
    source.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      commit('start');
    });
    wrap.append(source);

    return wrap;
  }
}

/** Asks the table decorations to be rebuilt without the document changing. */
const refreshTables = StateEffect.define<null>();

function tableDecorations(state: EditorState, sourceLabel: string): DecorationSet {
  const ranges = [];
  const selection = state.selection.main;
  for (const block of findTableBlocks(state.doc.toString())) {
    if (selection.to >= block.start && selection.from <= block.end) continue;
    ranges.push(
      Decoration.replace({
        widget: new TableWidget(block.start, block.end, block.rows, sourceLabel),
        block: true,
      }).range(block.start, block.end),
    );
  }
  return Decoration.set(ranges, true);
}

const tablePreview = (resolve: () => string) =>
  StateField.define<DecorationSet>({
    create: (state) => tableDecorations(state, resolve()),
    update: (decorations, transaction) => {
      const refreshed = transaction.effects.some((effect) => effect.is(refreshTables));
      if (!transaction.docChanged && !transaction.selection && !refreshed) return decorations;
      return tableDecorations(transaction.state, resolve());
    },
    provide: (field) => [
      EditorView.decorations.from(field),
      EditorView.atomicRanges.of((view) => view.state.field(field, false) ?? Decoration.none),
    ],
  });

/**
 * A task item drawn as a checkbox with its text beside it. The tick is written
 * to the document, so it is the note itself that remembers it; the text comes
 * back as source when the caret reaches the line.
 */
class TaskWidget extends WidgetType {
  constructor(
    readonly from: number,
    readonly to: number,
    readonly checked: boolean,
    readonly text: string,
    readonly markOffset: number,
    readonly textOffset: number,
  ) {
    super();
  }

  override eq(other: TaskWidget): boolean {
    return (
      other.from === this.from &&
      other.to === this.to &&
      other.checked === this.checked &&
      other.text === this.text &&
      other.textOffset === this.textOffset
    );
  }

  ignoreMutation(): boolean {
    return true;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'noto-code-task';
    wrap.dataset.checked = this.checked ? '1' : '0';

    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'noto-code-task-box';
    box.checked = this.checked;
    box.setAttribute('aria-label', this.text || 'task');
    box.addEventListener('change', () => {
      const text = view.state.doc.toString();
      const mark = text[this.markOffset];
      if (mark === undefined) return;
      view.dispatch({
        changes: { from: this.markOffset, to: this.markOffset + 1, insert: box.checked ? 'x' : ' ' },
      });
    });

    const label = document.createElement('span');
    label.className = 'noto-code-task-text';
    label.textContent = this.text;
    // Pressing the text puts the caret in the line, which brings the source
    // back for editing, exactly like the picture and the table.
    label.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const at = Math.min(this.textOffset, view.state.doc.length);
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
      view.focus();
    });

    wrap.append(box, label);
    wrap.addEventListener('mousedown', (event) => {
      if ((event.target as HTMLElement | null)?.tagName === 'INPUT') event.stopPropagation();
    });

    return wrap;
  }
}

function taskDecorations(state: EditorState): DecorationSet {
  const ranges = [];
  const text = state.doc.toString();
  const selection = state.selection.main;
  for (const line of findTaskLines(text)) {
    // The line being typed stays source, so a list is written a line at a time
    // while the items above it are already boxes.
    if (selection.to >= line.start && selection.from <= line.end) continue;
    ranges.push(
      Decoration.replace({
        widget: new TaskWidget(
          line.start,
          line.end,
          line.checked,
          line.text,
          line.markOffset,
          line.textOffset,
        ),
        block: true,
      }).range(line.start, line.end),
    );
  }
  return Decoration.set(ranges, true);
}

const taskPreview = () =>
  StateField.define<DecorationSet>({
    create: (state) => taskDecorations(state),
    update: (decorations, transaction) => {
      if (!transaction.docChanged && !transaction.selection) return decorations;
      return taskDecorations(transaction.state);
    },
    provide: (field) => [
      EditorView.decorations.from(field),
      EditorView.atomicRanges.of((view) => view.state.field(field, false) ?? Decoration.none),
    ],
  });

/** Enter at the end of a task item starts the next one; an empty one ends the list. */
const continueTaskList = (view: EditorView): boolean => {
  const selection = view.state.selection.main;
  if (!selection.empty) return false;
  const line = view.state.doc.lineAt(selection.head);
  if (selection.head !== line.to) return false;
  const match = /^(\s*)([-*+])\s+\[([ xX])\]\s?(.*)$/.exec(line.text);
  if (!match) return false;
  if ((match[4] ?? '').trim() === '') {
    view.dispatch({ changes: { from: line.from, to: line.to, insert: '' }, selection: { anchor: line.from } });
    return true;
  }
  const insert = nextTaskLine(match[1] ?? '', match[2] ?? '-');
  view.dispatch({
    changes: { from: selection.head, insert },
    selection: { anchor: selection.head + insert.length },
    scrollIntoView: true,
  });
  return true;
};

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
  /** Title of the button that shows a drawn table as its markdown source. */
  tableSourceLabel?: string;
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
 * The hit a search landed on. It is drawn as a mark so the range stays visible
 * while the caret is elsewhere, and it goes away on the next edit.
 */
const showHit = StateEffect.define<{ from: number; to: number } | null>();

const hitHighlight = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (marks, transaction) => {
    let next = transaction.docChanged ? Decoration.none : marks.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (!effect.is(showHit)) continue;
      const value = effect.value;
      next =
        value === null
          ? Decoration.none
          : Decoration.set([
              Decoration.mark({ class: 'noto-search-hit' }).range(
                Math.max(0, Math.min(value.from, transaction.state.doc.length)),
                Math.max(0, Math.min(value.to, transaction.state.doc.length)),
              ),
            ]);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/**
 * Steps the caret out of the table it is sitting at the end of, so the block
 * draws itself. Only a caret parked on the last character of a table with a
 * body row moves: mid-row typing is left alone.
 */
function leaveTable(view: EditorView) {
  const selection = view.state.selection.main;
  if (!selection.empty) return;
  const text = view.state.doc.toString();
  const block = tableBlockAt(text, selection.head);
  if (!block || selection.head !== block.end || block.rows.length < 2) return;
  if (text.slice(block.end).startsWith('\n')) {
    view.dispatch({ selection: { anchor: block.end + 1 }, scrollIntoView: true });
    return;
  }
  view.dispatch({
    changes: { from: block.end, insert: '\n' },
    selection: { anchor: block.end + 1 },
    scrollIntoView: true,
  });
}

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
  const tableLabelRef = useRef(props.tableSourceLabel ?? 'Edit table source');
  const settleTimer = useRef<number | null>(null);
  onChangeRef.current = props.onChange;
  onCursorRef.current = props.onCursorChange;
  resolveRef.current = props.resolveAttachment;
  tableLabelRef.current = props.tableSourceLabel ?? 'Edit table source';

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
        headingLinePlugin,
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
        tablePreview(() => tableLabelRef.current),
        taskPreview(),
        hitHighlight,
        EditorView.domEventHandlers({
          // Right-clicking a spot acts on that spot: the app's menu asks the
          // editor what is under the caret, so the caret moves there first.
          contextmenu: (event, view) => {
            const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (position !== null) view.dispatch({ selection: { anchor: position } });
            return false;
          },
        }),
        keymap.of([
          { key: 'Enter', run: continueTaskList },
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...foldKeymap,
          indentWithTab,
        ]),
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
          if (update.docChanged) {
            const pasted = update.transactions.some((tr) => tr.isUserEvent('input.paste'));
            const typed = update.transactions.some((tr) => tr.isUserEvent('input.type'));
            // A table that arrives in one go is a table already: the caret
            // steps past it so it draws itself instead of showing its pipes.
            if (pasted) window.setTimeout(() => leaveTable(update.view), 0);
            else if (typed) {
              if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
              settleTimer.current = window.setTimeout(() => {
                settleTimer.current = null;
                leaveTable(update.view);
              }, SETTLE_MS);
            }
          }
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
      if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
      settleTimer.current = null;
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
      reveal: (from: number, to: number) => {
        const view = viewRef.current;
        if (!view) return;
        const length = view.state.doc.length;
        const start = Math.max(0, Math.min(from, length));
        const end = Math.max(start, Math.min(to, length));
        view.dispatch({
          selection: { anchor: start, head: end },
          effects: [
            showHit.of({ from: start, to: end }),
            EditorView.scrollIntoView(start, { y: 'center' }),
          ],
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

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: refreshTables.of(null) });
  }, [props.tableSourceLabel]);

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
