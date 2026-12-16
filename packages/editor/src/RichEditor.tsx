import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { fitRichDocument, richToMarkdown, type RichDocument } from '@noto/core';

export interface RichEditorProps {
  content: RichDocument;
  dir: 'ltr' | 'rtl';
  ariaLabel?: string;
  onChange: (json: RichDocument, markdown: string) => void;
  /** Bumped by the app when the document is replaced (a tab switch, a restore). */
  documentKey: string;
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
 */
export function RichEditor({ content, dir, ariaLabel, onChange, documentKey }: RichEditorProps) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('https://');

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
      ],
      content: fitRichDocument(content),
      editorProps: {
        attributes: {
          dir,
          'aria-label': ariaLabel ?? 'Document text',
          class: 'noto-rich-content',
        },
      },
      onUpdate: ({ editor: instance }: { editor: { getJSON: () => unknown } }) => {
        const json = instance.getJSON() as RichDocument;
        onChangeRef.current(json, richToMarkdown(json));
      },
    },
    [documentKey, dir],
  );

  useEffect(() => {
    if (!editor) return;
    const current = JSON.stringify(editor.getJSON());
    const next = JSON.stringify(content);
    if (current !== next) editor.commands.setContent(fitRichDocument(content), { emitUpdate: false });
    // Only when the document itself changes, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentKey, editor]);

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
            setLinkOpen((open) => !open);
          }}
        >
          🔗
        </button>
        {linkOpen && (
          <span className="noto-rich-link-row">
            <input
              className="noto-rich-link-input"
              value={linkValue}
              onChange={(event) => setLinkValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  const href = linkValue.trim();
                  if (href && href !== 'https://') editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
                  setLinkOpen(false);
                } else if (event.key === 'Escape') {
                  setLinkOpen(false);
                }
              }}
              aria-label="Link address"
            />
            <button
              type="button"
              className="noto-rich-button"
              onClick={() => {
                const href = linkValue.trim();
                if (href && href !== 'https://') editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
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
      </div>
      <EditorContent editor={editor} className="noto-rich-surface" />
    </div>
  );
}
