import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Node } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { isSafeLinkHref, parseYouTubeUrl, richToMarkdown, youtubeEmbedFor, type RichDocument } from '@noto/core';
import { sanitizePastedHtml } from './sanitize.js';

export interface AttachedFile {
  id: string;
  filename: string;
}

export type TableAction =
  | 'addRowBefore'
  | 'addRowAfter'
  | 'deleteRow'
  | 'addColumnBefore'
  | 'addColumnAfter'
  | 'deleteColumn'
  | 'deleteTable';

export interface RichEditorHandle {
  insertImage: (attachmentId: string, alt: string) => void;
  insertFiles: (files: File[]) => void;
  /** A table with a header row: `rows` counts that header. */
  insertTable: (rows: number, columns: number) => void;
  /** Runs a table action where the caret is; false when it is not in a table. */
  tableAction: (action: TableAction) => boolean;
  isInTable: () => boolean;
}

export interface RichEditorProps {
  content: RichDocument;
  /** Changes when the reader zooms; the caret stays in view. */
  textZoom?: number;
  dir: 'ltr' | 'rtl';
  ariaLabel?: string;
  onChange: (json: RichDocument, markdown: string) => void;
  /** Bumped by the app when the document is replaced (a tab switch, a restore). */
  documentKey: string;
  /** Stores the bytes and returns the attachment, or null when it is refused. */
  onAttachFile?: (file: File) => Promise<AttachedFile | null>;
  /** Turns an attachment id into a URL the editor may render, or null. */
  resolveAttachment?: (attachmentId: string) => string | null;
  onNotice?: (message: string) => void;
  /** Reads an image off the clipboard and inserts it; offered as a toolbar button. */
  onPasteImage?: () => void;
  ref?: Ref<RichEditorHandle>;
}

interface ToolButton {
  id: string;
  label: string;
  title: string;
  isActive: (state: { bold: boolean; italic: boolean; strike: boolean; h1: boolean; h2: boolean; bullet: boolean; ordered: boolean; quote: boolean; code: boolean }) => boolean;
  run: () => void;
}

/**
 * Tiptap host for rich documents. The markdown projection is produced here on
 * every change, so the code view of the same document is always the current
 * text and not a stale rendering.
 *
 * Media is by reference: an image node holds an attachment id, never a blob URL,
 * so the stored document survives a reload. A video node holds an id that was
 * parsed from a YouTube address, and renders a sandboxed iframe from the
 * no-cookie host.
 */
export function RichEditor(props: RichEditorProps) {
  const onChangeRef = useRef(props.onChange);
  onChangeRef.current = props.onChange;
  const resolveRef = useRef(props.resolveAttachment);
  resolveRef.current = props.resolveAttachment;
  const attachRef = useRef(props.onAttachFile);
  attachRef.current = props.onAttachFile;
  const noticeRef = useRef(props.onNotice);
  noticeRef.current = props.onNotice;

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('https://');
  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [youtubeValue, setYoutubeValue] = useState('https://');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const ImageNode = useRef(
    Node.create({
      name: 'image',
      group: 'block',
      atom: true,
      draggable: true,
      addAttributes: () => ({
        attachmentId: { default: '' },
        alt: { default: '' },
        // How wide the picture is in the text column, and where it lines up.
        // Both live in the reference's title in the markdown, so a note keeps
        // them through a switch of view.
        width: { default: null },
        align: { default: null },
      }),
      parseHTML: () => [{ tag: 'img[data-attachment-id]' }],
      renderHTML: ({ HTMLAttributes }) => ['img', { ...HTMLAttributes, 'data-attachment-id': HTMLAttributes.attachmentId }],
      addNodeView: () => ({ node, editor, getPos }) => {
        const wrapper = document.createElement('div');
        wrapper.className = 'noto-image-wrap';
        const url = resolveRef.current?.(String(node.attrs.attachmentId ?? ''));
        if (!url) {
          wrapper.dataset.missing = '1';
          wrapper.textContent = 'missing image';
          return { dom: wrapper };
        }
        const img = document.createElement('img');
        img.className = 'noto-doc-image';
        img.alt = String(node.attrs.alt ?? '');
        img.loading = 'lazy';
        img.src = url;
        if (typeof node.attrs.width === 'number') img.style.width = `${node.attrs.width}%`;
        wrapper.dataset.align = String(node.attrs.align ?? 'start');
        wrapper.append(img);

        /**
         * A grip that moves the image with the pointer. A native drag of a node
         * view is unreliable across browsers (and can duplicate the image), so the
         * move is done as a transaction: delete where it was, insert where it lands.
         */
        const grip = document.createElement('button');
        grip.type = 'button';
        grip.className = 'noto-image-grip';
        grip.title = 'Drag to move';
        grip.setAttribute('aria-label', 'Drag to move the image');
        grip.textContent = '⠿';
        let startY = 0;
        let startX = 0;
        let dragging = false;
        grip.addEventListener('pointerdown', (event: PointerEvent) => {
          event.preventDefault();
          startX = event.clientX;
          startY = event.clientY;
          dragging = true;
          grip.setPointerCapture(event.pointerId);
          wrapper.classList.add('is-dragging');
        });
        const finish = (event: PointerEvent) => {
          if (!dragging) return;
          dragging = false;
          wrapper.classList.remove('is-dragging');
          const moved = Math.abs(event.clientY - startY) + Math.abs(event.clientX - startX);
          if (moved < 8) return;
          const target = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
          const position = typeof getPos === 'function' ? getPos() : null;
          if (!target || position === null || position === undefined) return;
          const size = node.nodeSize;
          const transaction = editor.state.tr;
          transaction.delete(position, position + size);
          const insertAt = target.pos > position ? target.pos - size : target.pos;
          transaction.insert(Math.max(0, insertAt), node);
          editor.view.dispatch(transaction);
        };
        grip.addEventListener('pointerup', finish);
        grip.addEventListener('pointercancel', () => {
          dragging = false;
          wrapper.classList.remove('is-dragging');
        });
        wrapper.append(grip);
        return { dom: wrapper, update: (updated: typeof node) => updated.type.name === node.type.name };
      },
    }),
  ).current;

  const YoutubeNode = useRef(
    Node.create({
      name: 'youtube',
      group: 'block',
      atom: true,
      draggable: true,
      addAttributes: () => ({ videoId: { default: '' }, url: { default: '' } }),
      parseHTML: () => [{ tag: 'div[data-youtube-id]' }],
      renderHTML: ({ HTMLAttributes }) => ['div', { 'data-youtube-id': HTMLAttributes.videoId }],
      addNodeView: () => ({ node }) => {
        const wrapper = document.createElement('div');
        wrapper.className = 'noto-embed';
        const id = String(node.attrs.videoId ?? '');
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
          wrapper.dataset.missing = '1';
          wrapper.textContent = 'invalid video';
          return { dom: wrapper };
        }
        const frame = document.createElement('iframe');
        frame.src = youtubeEmbedFor(id);
        frame.title = 'YouTube video';
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
        frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        frame.setAttribute('allow', 'encrypted-media; picture-in-picture');
        frame.setAttribute('allowfullscreen', 'true');
        frame.loading = 'lazy';
        wrapper.append(frame);
        return { dom: wrapper };
      },
    }),
  ).current;

  const editorRef = useRef<ReturnType<typeof useEditor> | null>(null);

  /**
   * Inserts a block atom and leaves a text cursor after it. An atom stays
   * selected after insertion, so without this the next insert would replace it.
   */
  const insertNode = (node: Record<string, unknown>) => {
    const instance = editorRef.current;
    if (!instance) return;
    instance.chain().focus().insertContent(node).run();
    instance.commands.setTextSelection(instance.state.selection.to);
  };

  const insertFiles = async (files: File[]) => {
    for (const file of files) {
      const attached = await attachRef.current?.(file);
      if (attached) {
        insertNode({ type: 'image', attrs: { attachmentId: attached.id, alt: attached.filename } });
      }
    }
  };

  const editor = useEditor(
    {
      // Tiptap v3 does not re-render on every transaction by default, which
      // leaves the toolbar's pressed state showing the previous selection.
      shouldRerenderOnTransaction: true,
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
          link: { openOnClick: false, autolink: true },
        }),
        ImageNode,
        YoutubeNode,
        Table.configure({ resizable: false, allowTableNodeSelection: true }),
        TableRow,
        TableHeader,
        TableCell,
      ],
      content: props.content,
      editorProps: {
        attributes: {
          dir: props.dir,
          'aria-label': props.ariaLabel ?? 'Document text',
          class: 'noto-rich-content',
        },
        handleClick: (_view, _pos, event) => {
          const anchor = (event.target as HTMLElement | null)?.closest('a');
          const href = anchor?.getAttribute('href');
          if (!href) return false;
          event.preventDefault();
          if (!isSafeLinkHref(href)) {
            noticeRef.current?.(`refused link: ${href.slice(0, 40)}`);
            return true;
          }
          window.open(href, '_blank', 'noopener,noreferrer');
          return true;
        },
        handleDrop: (_view, event) => {
          const dropped = Array.from((event as DragEvent).dataTransfer?.files ?? []);
          if (dropped.length === 0 || !attachRef.current) return false;
          event.preventDefault();
          void insertFiles(dropped);
          return true;
        },
        transformPastedHTML: (html: string) => sanitizePastedHtml(html),
        handleDOMEvents: {
          // Right-clicking a cell acts on that cell: the app's menu asks this
          // editor whether the caret is in a table, so the caret moves first.
          contextmenu: (view, event) => {
            const position = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (position) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(position.pos))));
            return false;
          },
        },
        handlePaste: (_view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith('image/'));
          if (files.length === 0 || !attachRef.current) return false;
          void insertFiles(files);
          return true;
        },
      },
      onUpdate: ({ editor: instance }: { editor: { getJSON: () => unknown } }) => {
        const json = instance.getJSON() as RichDocument;
        onChangeRef.current(json, richToMarkdown(json));
      },
    },
    [props.documentKey, props.dir],
  );

  editorRef.current = editor;

  useImperativeHandle(
    props.ref,
    () => ({
      insertImage: (attachmentId: string, alt: string) => {
        insertNode({ type: 'image', attrs: { attachmentId, alt } });
      },
      insertFiles: (files: File[]) => {
        void insertFiles(files);
      },
      insertTable: (rows: number, columns: number) => {
        const instance = editorRef.current;
        if (!instance) return;
        instance
          .chain()
          .focus()
          .insertTable({
            rows: Math.max(2, Math.min(200, Math.round(rows))),
            cols: Math.max(1, Math.min(30, Math.round(columns))),
            withHeaderRow: true,
          })
          .run();
      },
      tableAction: (action: TableAction) => {
        const instance = editorRef.current;
        if (!instance || !instance.isActive('table')) return false;
        const chain = instance.chain().focus();
        switch (action) {
          case 'addRowBefore':
            return chain.addRowBefore().run();
          case 'addRowAfter':
            return chain.addRowAfter().run();
          case 'deleteRow':
            return chain.deleteRow().run();
          case 'addColumnBefore':
            return chain.addColumnBefore().run();
          case 'addColumnAfter':
            return chain.addColumnAfter().run();
          case 'deleteColumn':
            return chain.deleteColumn().run();
          case 'deleteTable':
            return chain.deleteTable().run();
          default:
            return false;
        }
      },
      isInTable: () => Boolean(editorRef.current?.isActive('table')),
    }),
    [],
  );

  useEffect(() => {
    editor?.commands.scrollIntoView();
  }, [props.textZoom, editor]);

  useEffect(() => {
    if (!editor) return;
    const current = JSON.stringify(editor.getJSON());
    const next = JSON.stringify(props.content);
    if (current !== next) editor.commands.setContent(props.content, { emitUpdate: false });
    // Only when the document itself changes, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.documentKey, editor]);

  if (!editor) return <div className="noto-rich-editor" />;

  const state = {
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    strike: editor.isActive('strike'),
    h1: editor.isActive('heading', { level: 1 }),
    h2: editor.isActive('heading', { level: 2 }),
    bullet: editor.isActive('bulletList'),
    ordered: editor.isActive('orderedList'),
    quote: editor.isActive('blockquote'),
    code: editor.isActive('codeBlock'),
  };

  const buttons: ToolButton[] = [
    { id: 'bold', label: 'B', title: 'Bold', isActive: (s) => s.bold, run: () => editor.chain().focus().toggleBold().run() },
    { id: 'italic', label: 'I', title: 'Italic', isActive: (s) => s.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { id: 'strike', label: 'S', title: 'Strikethrough', isActive: (s) => s.strike, run: () => editor.chain().focus().toggleStrike().run() },
    { id: 'h1', label: 'H1', title: 'Heading 1', isActive: (s) => s.h1, run: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
    { id: 'h2', label: 'H2', title: 'Heading 2', isActive: (s) => s.h2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { id: 'bullet', label: '•', title: 'Bullet list', isActive: (s) => s.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { id: 'ordered', label: '1.', title: 'Numbered list', isActive: (s) => s.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
    { id: 'quote', label: '❝', title: 'Quote', isActive: (s) => s.quote, run: () => editor.chain().focus().toggleBlockquote().run() },
    { id: 'code', label: '</>', title: 'Code block', isActive: (s) => s.code, run: () => editor.chain().focus().toggleCodeBlock().run() },
  ];

  const insertVideo = () => {
    const embed = parseYouTubeUrl(youtubeValue);
    if (!embed) {
      noticeRef.current?.(`refused video: ${youtubeValue.slice(0, 60)}`);
      return;
    }
    insertNode({ type: 'youtube', attrs: { videoId: embed.id, url: embed.watchUrl } });
    setYoutubeOpen(false);
  };

  return (
    <div className="noto-rich-editor">
      <div className="noto-rich-toolbar" role="toolbar" aria-label="Formatting">
        {buttons.map((button) => (
          <button
            key={button.id}
            type="button"
            className={`noto-rich-button ${button.isActive(state) ? 'is-active' : ''}`}
            aria-pressed={button.isActive(state)}
            title={button.title}
            onClick={button.run}
          >
            {button.label}
          </button>
        ))}
        <button
          type="button"
          className={`noto-rich-button ${editor.isActive('link') ? 'is-active' : ''}`}
          title="Link"
          onClick={() => {
            const previous = editor.getAttributes('link').href as string | undefined;
            setLinkValue(previous ?? 'https://');
            setYoutubeOpen(false);
            setLinkOpen((open) => !open);
          }}
        >
          🔗
        </button>
        {props.onPasteImage && (
          <button
            type="button"
            className="noto-rich-button"
            title="Screenshot (paste from clipboard)"
            onClick={() => props.onPasteImage?.()}
          >
            &#10697;
          </button>
        )}
        <button type="button" className="noto-rich-button" title="Image" onClick={() => fileRef.current?.click()}>
          🖼
        </button>
        <button
          type="button"
          className={`noto-rich-button ${youtubeOpen ? 'is-active' : ''}`}
          title="YouTube video"
          onClick={() => {
            setYoutubeValue('https://');
            setLinkOpen(false);
            setYoutubeOpen((open) => !open);
          }}
        >
          ▶
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="noto-rich-file"
          aria-label="Image file"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            void insertFiles(files);
          }}
        />
        {linkOpen && (
          <span className="noto-rich-link-row">
            <input
              className="noto-rich-link-input"
              value={linkValue}
              onChange={(event) => setLinkValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setLinkOpen(false);
                  return;
                }
                if (event.key !== 'Enter') return;
                const href = linkValue.trim();
                if (href && href !== 'https://') {
                  if (!isSafeLinkHref(href)) {
                    noticeRef.current?.(`refused link: ${href.slice(0, 40)}`);
                    return;
                  }
                  editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
                }
                setLinkOpen(false);
              }}
              aria-label="Link address"
            />
            <button
              type="button"
              className="noto-rich-button"
              onClick={() => {
                const href = linkValue.trim();
                if (href && href !== 'https://') {
                  if (!isSafeLinkHref(href)) {
                    noticeRef.current?.(`refused link: ${href.slice(0, 40)}`);
                    return;
                  }
                  editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
                }
                setLinkOpen(false);
              }}
            >
              OK
            </button>
            <button
              type="button"
              className="noto-rich-button"
              onClick={() => {
                editor.chain().focus().unsetLink().run();
                setLinkOpen(false);
              }}
            >
              ✕
            </button>
          </span>
        )}
        {youtubeOpen && (
          <span className="noto-rich-link-row">
            <input
              className="noto-rich-link-input"
              value={youtubeValue}
              placeholder="https://youtu.be/..."
              onChange={(event) => setYoutubeValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setYoutubeOpen(false);
                if (event.key === 'Enter') insertVideo();
              }}
              aria-label="YouTube address"
            />
            <button type="button" className="noto-rich-button" onClick={insertVideo}>
              OK
            </button>
          </span>
        )}
      </div>
      <EditorContent editor={editor} className="noto-rich-surface" />
    </div>
  );
}
