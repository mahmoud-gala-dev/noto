/**
 * Attachment uploads: what may go up, in what order, and what a failure looks
 * like.
 *
 * The caps live here rather than in the UI so the same numbers apply to the
 * panel, the queue and any later background drain. A file over the per-file cap
 * is refused before a single byte is read; a file that would push the document
 * past its total budget is refused with the numbers that explain why.
 */

export interface UploadCandidate {
  id: string;
  documentId: string;
  filename: string;
  byteSize: number;
}

export interface UploadLimits {
  perFileBytes: number;
  perDocumentBytes: number;
}

export interface RefusedUpload {
  id: string;
  filename: string;
  reason: 'too-large' | 'over-budget';
  byteSize: number;
}

export interface UploadPlan {
  ready: UploadCandidate[];
  refused: RefusedUpload[];
  /** Bytes already stored for this document, before the plan. */
  usedBytes: number;
  /** Bytes the plan would add. */
  plannedBytes: number;
}

/**
 * Decide what can be uploaded now.
 *
 * Order is the order given, and the budget is spent as it goes, so the answer is
 * stable: the same list always yields the same plan instead of depending on which
 * file happened to be measured first.
 */
export function planAttachmentUploads(
  candidates: UploadCandidate[],
  usedBytes: number,
  limits: UploadLimits,
): UploadPlan {
  const ready: UploadCandidate[] = [];
  const refused: RefusedUpload[] = [];
  let spent = 0;

  for (const candidate of candidates) {
    if (candidate.byteSize > limits.perFileBytes) {
      refused.push({ id: candidate.id, filename: candidate.filename, reason: 'too-large', byteSize: candidate.byteSize });
      continue;
    }
    if (usedBytes + spent + candidate.byteSize > limits.perDocumentBytes) {
      refused.push({ id: candidate.id, filename: candidate.filename, reason: 'over-budget', byteSize: candidate.byteSize });
      continue;
    }
    spent += candidate.byteSize;
    ready.push(candidate);
  }

  return { ready, refused, usedBytes, plannedBytes: spent };
}

export interface UploadPort {
  upload(attachment: UploadCandidate): Promise<void>;
}

export interface UploadProgress {
  id: string;
  filename: string;
  completed: number;
  total: number;
}

export interface UploadReport {
  uploaded: string[];
  failed: { id: string; filename: string; message: string }[];
}

/**
 * Upload one file at a time and keep going after a failure.
 *
 * Sequential on purpose: attachments are large, and a burst of parallel uploads
 * on a slow link makes every one of them slower without finishing any sooner. A
 * failure is recorded and the next file is attempted, so one bad file cannot
 * block the rest.
 */
export async function runAttachmentUploads(
  plan: UploadPlan,
  port: UploadPort,
  onProgress?: (progress: UploadProgress) => void,
): Promise<UploadReport> {
  const uploaded: string[] = [];
  const failed: UploadReport['failed'] = [];
  const total = plan.ready.length;

  for (const [index, candidate] of plan.ready.entries()) {
    try {
      await port.upload(candidate);
      uploaded.push(candidate.id);
    } catch (error) {
      failed.push({
        id: candidate.id,
        filename: candidate.filename,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    onProgress?.({
      id: candidate.id,
      filename: candidate.filename,
      completed: index + 1,
      total,
    });
  }

  return { uploaded, failed };
}
