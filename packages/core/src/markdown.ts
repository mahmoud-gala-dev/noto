/**
 * The bridge between a rich document (Tiptap JSON) and plain markdown text.
 *
 * It covers the subset the app can represent losslessly. Anything outside that
 * subset is left as literal text instead of being dropped, which is what makes
 * a switch from rich to code and back safe to offer.
 */

import { imageMarkdown, IMAGE_REFERENCE, parseImageMeta } from './images.js';
import { isTableDivider, splitTableRow } from './tables.js';

export interface RichMark {
  type: 'bold' | 'italic' | 'strike' | 'code' | 'link';
  attrs?: { href?: string };
}

export interface RichNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  marks?: RichMark[];
  text?: string;
}

export interface RichDocument extends RichNode {
  type: 'doc';
  content: RichNode[];
}

const escapeMarkdown = (text: string): string => text.replace(/([\\`*_[\]])/g, '\\$1');

const unescapeMarkdown = (text: string): string => text.replace(/\\([\\`*_[\]])/g, '$1');

interface InlineRule {
  pattern: RegExp;
  mark: RichMark['type'];
}

const INLINE_RULES: InlineRule[] = [
  { pattern: /\*\*([^*]+)\*\*/g, mark: 'bold' },
  { pattern: /__([^_]+)__/g, mark: 'bold' },
  { pattern: /~~([^~]+)~~/g, mark: 'strike' },
  { pattern: /`([^`]+)`/g, mark: 'code' },
  { pattern: /\*([^*]+)\*/g, mark: 'italic' },
  { pattern: /_([^_]+)_/g, mark: 'italic' },
];

function parseInline(text: string): RichNode[] {
  if (text.length === 0) return [];
  for (const rule of INLINE_RULES) {
    const match = rule.pattern.exec(text);
    if (!match || match.index === undefined) continue;
    const before = text.slice(0, match.index);
    const inner = match[1] ?? '';
    const after = text.slice(match.index + match[0].length);
    const nodes: RichNode[] = [];
    if (before) nodes.push(...parseInline(before));
    nodes.push({ type: 'text', text: unescapeMarkdown(inner), marks: [{ type: rule.mark }] });
    if (after) nodes.push(...parseInline(after));
    return nodes;
  }
  const linkMatch = /\[([^\]]+)\]\(([^)\s]+)\)/.exec(text);
  if (linkMatch && linkMatch.index !== undefined) {
    const before = text.slice(0, linkMatch.index);
    const after = text.slice(linkMatch.index + linkMatch[0].length);
    const nodes: RichNode[] = [];
    if (before) nodes.push(...parseInline(before));
    nodes.push({
      type: 'text',
      text: unescapeMarkdown(linkMatch[1] ?? ''),
      marks: [{ type: 'link', attrs: { href: linkMatch[2] ?? '' } }],
    });
    if (after) nodes.push(...parseInline(after));
    return nodes;
  }
  return [{ type: 'text', text: unescapeMarkdown(text) }];
}

/** One table block: a header row, then body rows, every row the same width. */
function tableToRich(rows: readonly string[][]): RichNode {
  const width = Math.max(1, ...rows.map((row) => row.length));
  const content: RichNode[] = rows.map((row, rowIndex) => ({
    type: 'tableRow',
    content: Array.from({ length: width }, (_unused, columnIndex) => ({
      type: rowIndex === 0 ? 'tableHeader' : 'tableCell',
      content: [{ type: 'paragraph', content: parseInline(row[columnIndex] ?? '') }],
    })),
  }));
  return { type: 'table', content };
}

/** Markdown in, Tiptap-shaped JSON out. */
export function markdownToRich(markdown: string): RichDocument {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const content: RichNode[] = [];
  let index = 0;

  const flushParagraph = (buffer: string[]) => {
    if (buffer.length === 0) return;
    const inline = parseInline(buffer.join('\n'));
    if (inline.length > 0) content.push({ type: 'paragraph', content: inline });
    buffer.length = 0;
  };

  const paragraph: string[] = [];

  while (index < lines.length) {
    const line = lines[index] as string;

    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      flushParagraph(paragraph);
      const language = fence[1] ?? '';
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index] as string)) {
        body.push(lines[index] as string);
        index += 1;
      }
      index += 1;
      content.push({
        type: 'codeBlock',
        attrs: { language: language || null },
        content: body.length > 0 ? [{ type: 'text', text: body.join('\n') }] : [],
      });
      continue;
    }

    const image = IMAGE_REFERENCE.exec(line);
    if (image) {
      flushParagraph(paragraph);
      const meta = parseImageMeta(image[3]);
      content.push({
        type: 'image',
        attrs: { attachmentId: image[2] ?? '', alt: image[1] ?? '', width: meta.width, align: meta.align },
      });
      index += 1;
      continue;
    }

    // A table is a header row over a divider row, then body rows: the same
    // shape the plain view writes, so a note reads the same in both views.
    const divider = lines[index + 1];
    if (line.includes('|') && divider !== undefined && isTableDivider(divider)) {
      flushParagraph(paragraph);
      const rows: string[][] = [splitTableRow(line)];
      index += 2;
      while (index < lines.length && (lines[index] as string).includes('|')) {
        rows.push(splitTableRow(lines[index] as string));
        index += 1;
      }
      content.push(tableToRich(rows));
      continue;
    }

    const youtube = /^\[youtube\]\((https?:\/\/[^)]+)\)$/.exec(line);
    if (youtube) {
      flushParagraph(paragraph);
      content.push({ type: 'youtube', attrs: { videoId: '', url: youtube[1] ?? '' } });
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(paragraph);
      content.push({
        type: 'heading',
        attrs: { level: (heading[1] ?? '#').length },
        content: parseInline(heading[2] ?? ''),
      });
      index += 1;
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flushParagraph(paragraph);
      content.push({ type: 'horizontalRule' });
      index += 1;
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flushParagraph(paragraph);
      const body: string[] = [quote[1] ?? ''];
      index += 1;
      while (index < lines.length && /^>\s?/.test(lines[index] as string)) {
        body.push((lines[index] as string).replace(/^>\s?/, ''));
        index += 1;
      }
      content.push({ type: 'blockquote', content: [{ type: 'paragraph', content: parseInline(body.join('\n')) }] });
      continue;
    }

    const listItem = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(line);
    if (listItem) {
      flushParagraph(paragraph);
      const ordered = /\d+\./.test(listItem[2] ?? '');
      const items: RichNode[] = [];
      let start = ordered ? Number.parseInt((listItem[2] ?? '1.').replace('.', ''), 10) : 1;
      while (index < lines.length) {
        const current = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(lines[index] as string);
        if (!current) break;
        const isOrdered = /\d+\./.test(current[2] ?? '');
        if (isOrdered !== ordered) break;
        if (ordered && items.length === 0) start = Number.parseInt((current[2] ?? '1.').replace('.', ''), 10);
        items.push({ type: 'listItem', content: [{ type: 'paragraph', content: parseInline(current[3] ?? '') }] });
        index += 1;
      }
      content.push({
        type: ordered ? 'orderedList' : 'bulletList',
        ...(ordered ? { attrs: { start } } : {}),
        content: items,
      });
      continue;
    }

    if (line.trim() === '') {
      flushParagraph(paragraph);
      index += 1;
      continue;
    }

    paragraph.push(line);
    index += 1;
  }

  flushParagraph(paragraph);
  if (content.length === 0) content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}

const markWrappers: Record<RichMark['type'], [string, string]> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  strike: ['~~', '~~'],
  code: ['`', '`'],
  link: ['[', ']'],
};

function inlineToMarkdown(nodes: readonly RichNode[] | undefined): string {
  if (!nodes) return '';
  return nodes
    .map((node) => {
      if (node.type !== 'text' || node.text === undefined) {
        if (node.type === 'hardBreak') return '\n';
        return inlineToMarkdown(node.content);
      }
      let text = escapeMarkdown(node.text);
      for (const mark of node.marks ?? []) {
        const [open, close] = markWrappers[mark.type];
        text = mark.type === 'link' ? `${open}${text}${close}(${mark.attrs?.href ?? ''})` : `${open}${text}${close}`;
      }
      return text;
    })
    .join('');
}

/** Tiptap-shaped JSON in, markdown out. */
export function richToMarkdown(doc: RichNode): string {
  const blocks: string[] = [];

  const walk = (node: RichNode, depth = 0): void => {
    switch (node.type) {
      case 'doc':
        for (const child of node.content ?? []) walk(child, depth);
        break;
      case 'heading': {
        const level = Number(node.attrs?.level ?? 1);
        blocks.push(`${'#'.repeat(Math.min(6, Math.max(1, level)))} ${inlineToMarkdown(node.content)}`);
        break;
      }
      case 'paragraph':
        blocks.push(inlineToMarkdown(node.content));
        break;
      case 'codeBlock': {
        const language = (node.attrs?.language as string | null) ?? '';
        const body = (node.content ?? []).map((child) => child.text ?? '').join('');
        blocks.push(`\`\`\`${language}\n${body}\n\`\`\``);
        break;
      }
      case 'blockquote':
        blocks.push(
          (node.content ?? [])
            .map((child) => `> ${inlineToMarkdown(child.content)}`)
            .join('\n'),
        );
        break;
      case 'horizontalRule':
        blocks.push('---');
        break;
      case 'image':
        blocks.push(
          imageMarkdown(String(node.attrs?.alt ?? ''), String(node.attrs?.attachmentId ?? ''), {
            width: typeof node.attrs?.width === 'number' ? node.attrs.width : null,
            align: (node.attrs?.align as 'start' | 'center' | 'end' | null) ?? null,
          }),
        );
        break;
      case 'table': {
        const rows = (node.content ?? []).map((row) =>
          (row.content ?? []).map((cell) =>
            (cell.content ?? [])
              .map((child) => inlineToMarkdown(child.content))
              .join(' ')
              .replace(/\|/g, '\\|')
              .trim(),
          ),
        );
        const header = rows[0];
        if (!header) break;
        const width = Math.max(1, ...rows.map((row) => row.length));
        const line = (cells: readonly string[]) =>
          `| ${Array.from({ length: width }, (_unused, index) => cells[index] ?? '').join(' | ')} |`;
        blocks.push(
          [line(header), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n'),
        );
        break;
      }
      case 'youtube':
        blocks.push(`[youtube](${String(node.attrs?.url ?? '')})`);
        break;
      case 'bulletList': {
        const lines = (node.content ?? []).map((item) => {
          const text = (item.content ?? []).map((child) => inlineToMarkdown(child.content)).join(' ');
          return `- ${text}`;
        });
        blocks.push(lines.join('\n'));
        break;
      }
      case 'orderedList': {
        const start = Number(node.attrs?.start ?? 1);
        const lines = (node.content ?? []).map((item, position) => {
          const text = (item.content ?? []).map((child) => inlineToMarkdown(child.content)).join(' ');
          return `${start + position}. ${text}`;
        });
        blocks.push(lines.join('\n'));
        break;
      }
      default:
        blocks.push(inlineToMarkdown(node.content));
    }
  };

  walk(doc);
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trimEnd();
}

/** Constructs the rich editor cannot represent, in the order they are reported. */
export type RichSwitchWarning = 'heading' | 'image' | 'task' | 'nestedList';

/**
 * What a switch from code to rich text would change. Each entry names a
 * construct the rich schema has no node for, so the rich view shows it
 * flattened. Used to ask before a conversion instead of silently altering text.
 */
export function richSwitchWarnings(markdown: string): RichSwitchWarning[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const warnings: RichSwitchWarning[] = [];
  if (lines.some((line) => /^#{4,6}\s/.test(line))) warnings.push('heading');
  // An image the rich editor itself renders is not a loss; a remote image is.
  if (/!\[[^\]]*\]\((?!attachment:)[^)]*\)/.test(markdown)) warnings.push('image');
  if (lines.some((line) => /^\s*[-*+]\s+\[[ xX]\]\s/.test(line))) warnings.push('task');
  if (lines.some((line) => /^\s{2,}([-*+]|\d+\.)\s/.test(line))) warnings.push('nestedList');
  return warnings;
}

const RICH_NODE_TYPES = new Set([
  'doc',
  'paragraph',
  'heading',
  'text',
  'hardBreak',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'image',
  'youtube',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
]);

/**
 * Tiptap rejects a document that holds a node its schema does not know, so the
 * bridge's output is fitted before it reaches the editor: heading levels are
 * clamped to 1-3, and an unknown block keeps its text as a paragraph instead of
 * taking the whole editor down.
 */
export function fitRichDocument(doc: RichDocument): RichDocument {
  const fitNode = (node: RichNode): RichNode | null => {
    if (node.type === 'text') return node;
    if (node.type === 'heading') {
      const level = Math.min(3, Math.max(1, Number(node.attrs?.level ?? 1) || 1));
      return { ...node, attrs: { ...node.attrs, level }, content: fitContent(node.content) };
    }
    if (node.type === 'tableCell' || node.type === 'tableHeader') {
      const content = fitContent(node.content);
      const loose = content.length > 0 && content.every((child) => child.type === 'text');
      return { ...node, content: loose ? [{ type: 'paragraph', content }] : content };
    }
    if (!RICH_NODE_TYPES.has(node.type)) {
      const text = richToMarkdown(node).trim();
      return text ? { type: 'paragraph', content: [{ type: 'text', text }] } : null;
    }
    const content = fitContent(node.content);
    if (node.type === 'doc') return { type: 'doc', content };
    return { ...node, ...(node.content ? { content } : {}) };
  };
  const fitContent = (nodes: readonly RichNode[] | undefined): RichNode[] => {
    const out: RichNode[] = [];
    for (const node of nodes ?? []) {
      const fitted = fitNode(node);
      if (fitted) out.push(fitted);
    }
    return out;
  };
  return { type: 'doc', content: fitContent(doc.content) };
}
