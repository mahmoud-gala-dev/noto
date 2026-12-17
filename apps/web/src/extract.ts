/**
 * The text inside an uploaded file, read in the browser.
 *
 * Nothing here talks to a server: the PDF reader and the recogniser are part of
 * the app, loaded the first time a file of that kind is indexed, so the editor
 * never pays for them at start-up. A file whose text cannot be read is marked
 * as such rather than silently left out of search.
 */

export type ExtractionKind = 'pdf' | 'text' | 'image';

export interface Extraction {
  kind: ExtractionKind;
  text: string;
  /** Pages, for a PDF; null for anything else. */
  pages: number | null;
  /** True when the text came from a page image rather than a text layer. */
  recognised: boolean;
}

const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.log', '.yml', '.yaml', '.xml', '.html', '.htm'];
const TEXT_TYPES = ['text/', 'application/json', 'application/xml'];

const extensionOf = (filename: string): string => {
  const dot = filename.lastIndexOf('.');
  return dot === -1 ? '' : filename.slice(dot).toLowerCase();
};

export function extractionKindFor(mimeType: string, filename: string): ExtractionKind | null {
  const extension = extensionOf(filename);
  if (mimeType === 'application/pdf' || extension === '.pdf') return 'pdf';
  if (mimeType.startsWith('image/')) return 'image';
  if (TEXT_EXTENSIONS.includes(extension)) return 'text';
  if (TEXT_TYPES.some((prefix) => mimeType.startsWith(prefix))) return 'text';
  return null;
}

const decodeText = (bytes: Uint8Array): string => {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  // A file that decodes to control characters is not text whatever it claims.
  const control = (text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) ?? []).length;
  return control > text.length / 50 ? '' : text;
};

async function extractPdf(bytes: Uint8Array): Promise<Extraction> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const document = await pdfjs.getDocument({ data: bytes as unknown as Uint8Array<ArrayBuffer>, isEvalSupported: false }).promise;
  const pages: string[] = [];
  let recognised = false;
  for (let index = 1; index <= document.numPages; index += 1) {
    const page = await document.getPage(index);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    pages.push(line);
  }
  let text = pages.join('\n\n').trim();
  if (text.length === 0) {
    // A scan has no text layer: the pages are read as pictures instead.
    text = await recognisePdfPages(document);
    recognised = text.length > 0;
  }
  await document.destroy();
  return { kind: 'pdf', text, pages: pages.length, recognised };
}

async function recognisePdfPages(document: { numPages: number; getPage: (n: number) => Promise<unknown> }): Promise<string> {
  const { recogniseImage } = await import('./ocr');
  const parts: string[] = [];
  const limit = Math.min(document.numPages, 20);
  for (let index = 1; index <= limit; index += 1) {
    const page = (await document.getPage(index)) as {
      getViewport: (options: { scale: number }) => { width: number; height: number };
      render: (options: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> };
    };
    const viewport = page.getViewport({ scale: 2 });
    const canvas = window.document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) continue;
    await page.render({ canvasContext: context, viewport }).promise;
    try {
      const text = await recogniseImage(canvas);
      if (text) parts.push(text);
    } catch {
      // One page that cannot be read does not lose the rest of the document.
    }
  }
  return parts.join('\n\n').trim();
}

async function extractImage(bytes: Uint8Array, mimeType: string): Promise<Extraction> {
  const { recogniseImage } = await import('./ocr');
  const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType });
  const text = await recogniseImage(blob);
  return { kind: 'image', text, pages: null, recognised: true };
}

/** The text of one uploaded file, or null when it holds none this app can read. */
export async function extractFileText(bytes: Uint8Array, mimeType: string, filename: string): Promise<Extraction | null> {
  const kind = extractionKindFor(mimeType, filename);
  if (kind === 'text') return { kind, text: decodeText(bytes), pages: null, recognised: false };
  if (kind === 'pdf') return extractPdf(bytes);
  if (kind === 'image') return extractImage(bytes, mimeType);
  return null;
}
