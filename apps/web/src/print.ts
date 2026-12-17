/**
 * The note as a page for printing.
 *
 * The browser's own print dialog is what makes the PDF, so this only builds the
 * sheet: the title, the headings, the lists and the code, with nothing of the
 * app around them. Every piece of text is escaped here; the note's own markup
 * never becomes HTML.
 */

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Bold, italic and code inside one line, escaped first. */
export function inlineHtml(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/_([^_\n]+)_/g, '<em>$1</em>');
}

/** The note's markdown as the HTML a print sheet draws. */
export function markdownToPrintHtml(markdown: string): string {
  const out: string[] = [];
  let fenced = false;
  let code: string[] = [];
  let listOpen = false;

  const closeList = () => {
    if (listOpen) {
      out.push('</ul>');
      listOpen = false;
    }
  };
  const flushCode = () => {
    if (code.length > 0) out.push(`<pre>${escapeHtml(code.join('\n'))}</pre>`);
    code = [];
  };

  for (const raw of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) {
      if (fenced) flushCode();
      fenced = !fenced;
      continue;
    }
    if (fenced) {
      code.push(raw);
      continue;
    }
    const line = raw.replace(/\s+$/, '');
    if (line.trim().length === 0) {
      closeList();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inlineHtml(heading[2])}</h${level}>`);
      continue;
    }
    const task = /^\s*[-*+]\s+\[([ xX/])\]\s+(.*)$/.exec(line);
    if (task) {
      if (!listOpen) {
        out.push('<ul class="noto-print-tasks">');
        listOpen = true;
      }
      const mark = task[1].toLowerCase() === 'x' ? '☑' : task[1] === '/' ? '◐' : '☐';
      out.push(`<li>${mark} ${inlineHtml(task[2])}</li>`);
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      if (!listOpen) {
        out.push('<ul>');
        listOpen = true;
      }
      out.push(`<li>${inlineHtml(bullet[1])}</li>`);
      continue;
    }
    closeList();
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      out.push(`<blockquote>${inlineHtml(quote[1])}</blockquote>`);
      continue;
    }
    out.push(`<p>${inlineHtml(line)}</p>`);
  }
  closeList();
  flushCode();
  return out.join('\n');
}
