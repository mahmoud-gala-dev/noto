/**
 * Reading the text off a picture, in the browser.
 *
 * The recogniser is the app's own copy: the worker, the wasm core and the two
 * language files sit in the app's public folder and are served from the same
 * origin as the page, so nothing here needs a key, a server or a network the
 * app does not already have. They are fetched the first time a picture is
 * indexed, which keeps every byte of it out of start-up.
 */

type Recogniser = Awaited<ReturnType<typeof import('tesseract.js').createWorker>>;

let workerPromise: Promise<Recogniser> | null = null;

/** A file that sits beside the page, resolved from wherever the app is served. */
const assetUrl = (path: string): string => new URL(path, document.baseURI).href;

async function getWorker(): Promise<Recogniser> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const module = await import('tesseract.js');
      // Arabic first: a screenshot of his is more often Arabic than not, and
      // English rides along for the words that are always Latin.
      return module.createWorker(['ara', 'eng'], 1, {
        workerPath: assetUrl('ocr/worker.min.js'),
        corePath: assetUrl('ocr/tesseract-core-simd-lstm.wasm.js'),
        langPath: assetUrl('tessdata'),
        cacheMethod: 'none',
        logger: () => undefined,
        errorHandler: () => undefined,
      });
    })().catch((error: unknown) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

/** The text in a picture. Throws when the recogniser could not run at all. */
export async function recogniseImage(source: Blob | HTMLCanvasElement): Promise<string> {
  const worker = await getWorker();
  const result = await worker.recognize(source);
  return (result.data.text ?? '').replace(/\s+\n/g, '\n').trim();
}
