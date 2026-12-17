import { zipSync, strToU8 } from 'fflate';

/**
 * A note as a Word file.
 *
 * A .docx is a zip of XML parts, so this writes the smallest set Word needs:
 * the content types, the package relationships, the document, and a styles part
 * that names the paragraph styles the document refers to. Nothing here reaches
 * the network and nothing needs a library beyond the zip writer the app already
 * ships.
 */

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

const isRtl = (text: string): boolean => ARABIC.test(text);

interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
}

/** Inline markdown to runs: bold, italic and code, and nothing else. */
export function inlineRuns(text: string): Run[] {
  const runs: Run[] = [];
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`)/g;
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > index) runs.push({ text: text.slice(index, at) });
    const token = match[0];
    if (token.startsWith('**') || token.startsWith('__')) runs.push({ text: token.slice(2, -2), bold: true });
    else if (token.startsWith('`')) runs.push({ text: token.slice(1, -1), code: true });
    else runs.push({ text: token.slice(1, -1), italic: true });
    index = at + token.length;
  }
  if (index < text.length) runs.push({ text: text.slice(index) });
  return runs;
}

function paragraph(runs: Run[], style?: string, indent = 0, bullet = false): string {
  const plain = runs.map((run) => run.text).join('');
  const rtl = isRtl(plain);
  const properties: string[] = [];
  if (style) properties.push(`<w:pStyle w:val="${style}"/>`);
  if (rtl) properties.push('<w:bidi/>');
  if (indent > 0) properties.push(`<w:ind w:start="${indent * 360}"/>`);
  if (bullet) properties.push('<w:ind w:start="360" w:hanging="360"/>');
  const body = runs
    .map((run) => {
      const props: string[] = [];
      if (run.bold) props.push('<w:b/>');
      if (run.italic) props.push('<w:i/>');
      if (run.code) props.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
      if (isRtl(run.text)) props.push('<w:rtl/>');
      const rPr = props.length > 0 ? `<w:rPr>${props.join('')}</w:rPr>` : '';
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(run.text)}</w:t></w:r>`;
    })
    .join('');
  const prefix = bullet ? '<w:r><w:t xml:space="preserve">• </w:t></w:r>' : '';
  const pPr = properties.length > 0 ? `<w:pPr>${properties.join('')}</w:pPr>` : '';
  return `<w:p>${pPr}${prefix}${body}</w:p>`;
}

/** The document body: headings, lists, code and paragraphs. */
export function markdownToParagraphs(markdown: string): string[] {
  const paragraphs: string[] = [];
  let fenced = false;
  let codeLines: string[] = [];

  const flushCode = () => {
    if (codeLines.length === 0) return;
    for (const line of codeLines) {
      paragraphs.push(paragraph([{ text: line.length > 0 ? line : ' ', code: true }], 'Code'));
    }
    codeLines = [];
  };

  for (const raw of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) {
      if (fenced) flushCode();
      fenced = !fenced;
      continue;
    }
    if (fenced) {
      codeLines.push(raw);
      continue;
    }
    const line = raw.replace(/\s+$/, '');
    if (line.trim().length === 0) continue;
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = Math.min(6, heading[1].length);
      const style = level <= 3 ? `Heading${level}` : level <= 5 ? 'Heading4' : 'Heading5';
      paragraphs.push(paragraph(inlineRuns(heading[2]), style));
      continue;
    }
    const task = /^\s*[-*+]\s+\[([ xX/])\]\s+(.*)$/.exec(line);
    if (task) {
      const mark = task[1].toLowerCase() === 'x' ? '☑' : task[1] === '/' ? '◐' : '☐';
      paragraphs.push(paragraph([{ text: `${mark} ` }, ...inlineRuns(task[2])], undefined, 0, false));
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      paragraphs.push(paragraph(inlineRuns(bullet[1]), 'ListParagraph', 1, true));
      continue;
    }
    const numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (numbered) {
      paragraphs.push(paragraph([{ text: `${numbered[1]}. ` }, ...inlineRuns(numbered[2])], 'ListParagraph', 1, false));
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      paragraphs.push(paragraph(inlineRuns(quote[1]), 'Quote'));
      continue;
    }
    paragraphs.push(paragraph(inlineRuns(line)));
  }
  flushCode();
  return paragraphs;
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const PACKAGE_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const styleFor = (id: string, name: string, size: number, bold: boolean, extra = ''): string =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/>
<w:pPr><w:bidi/>${extra}</w:pPr>
<w:rPr><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/>${bold ? '<w:b/><w:bCs/>' : ''}</w:rPr></w:style>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>
<w:pPr><w:bidi/><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:style>
${styleFor('Heading1', 'heading 1', 22, true)}
${styleFor('Heading2', 'heading 2', 17, true)}
${styleFor('Heading3', 'heading 3', 14, true)}
${styleFor('Heading4', 'heading 4', 12, true)}
${styleFor('Heading5', 'heading 5', 11, true)}
${styleFor('ListParagraph', 'List Paragraph', 12, false)}
${styleFor('Quote', 'Quote', 12, false, '<w:ind w:start="360"/>')}
${styleFor('Code', 'Code', 10, false, '<w:shd w:val="clear" w:fill="F2F2F2"/>')}
</w:styles>`;

/** The note as a .docx file, ready to be saved. */
export function markdownToDocx(title: string, markdown: string): Uint8Array {
  const body = [
    paragraph([{ text: title, bold: true }], 'Heading1'),
    ...markdownToParagraphs(markdown),
  ].join('');
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/><w:bidi/></w:sectPr></w:body>
</w:document>`;

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(CONTENT_TYPES),
    '_rels/.rels': strToU8(PACKAGE_RELS),
    'word/document.xml': strToU8(document),
    'word/_rels/document.xml.rels': strToU8(DOCUMENT_RELS),
    'word/styles.xml': strToU8(STYLES),
  };
  return zipSync(files, { level: 6 });
}

/** The note without a first heading that only repeats the title, since the
 *  export already prints the title above everything else. */
export function withoutLeadingTitle(title: string, markdown: string): string {
  const match = /^\s*#\s+(.+?)\s*\n/.exec(markdown);
  if (!match) return markdown;
  return (match[1] ?? '').trim() === title.trim() ? markdown.slice(match[0].length) : markdown;
}

/** A file name that a file system will take, from a note's title. */
export function docxFileName(title: string): string {
  const clean = title
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${clean.length > 0 ? clean : 'noto'}.docx`;
}
