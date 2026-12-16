import { describe, expect, it } from 'vitest';
import { planAttachmentUploads, runAttachmentUploads, type UploadCandidate } from '../src/index';

const MB = 1024 * 1024;
const limits = { perFileBytes: 25 * MB, perDocumentBytes: 200 * MB };

const file = (id: string, byteSize: number): UploadCandidate => ({
  id,
  documentId: 'doc-1',
  filename: `${id}.png`,
  byteSize,
});

describe('planAttachmentUploads', () => {
  it('lets small files through and keeps the order', () => {
    const plan = planAttachmentUploads([file('a', MB), file('b', 2 * MB)], 0, limits);
    expect(plan.ready.map((item) => item.id)).toEqual(['a', 'b']);
    expect(plan.refused).toEqual([]);
    expect(plan.plannedBytes).toBe(3 * MB);
  });

  it('refuses a file over the per-file cap without spending budget', () => {
    const plan = planAttachmentUploads([file('big', 26 * MB), file('ok', MB)], 0, limits);
    expect(plan.ready.map((item) => item.id)).toEqual(['ok']);
    expect(plan.refused[0]).toMatchObject({ id: 'big', reason: 'too-large' });
  });

  it('refuses the file that would cross the document budget, and keeps the ones before it', () => {
    const plan = planAttachmentUploads([file('a', 10 * MB), file('b', 10 * MB)], 185 * MB, limits);
    expect(plan.ready.map((item) => item.id)).toEqual(['a']);
    expect(plan.refused[0]).toMatchObject({ id: 'b', reason: 'over-budget' });
    expect(plan.usedBytes).toBe(185 * MB);
  });

  it('counts bytes already stored against the budget', () => {
    const plan = planAttachmentUploads([file('a', 20 * MB)], 190 * MB, limits);
    expect(plan.ready).toEqual([]);
    expect(plan.refused).toHaveLength(1);
  });
});

describe('runAttachmentUploads', () => {
  it('reports progress after every file', async () => {
    const seen: string[] = [];
    const report = await runAttachmentUploads(
      planAttachmentUploads([file('a', MB), file('b', MB)], 0, limits),
      { upload: async () => undefined },
      (progress) => seen.push(`${progress.completed}/${progress.total}:${progress.id}`),
    );
    expect(report.uploaded).toEqual(['a', 'b']);
    expect(seen).toEqual(['1/2:a', '2/2:b']);
  });

  it('records a failure and still uploads the rest', async () => {
    const report = await runAttachmentUploads(planAttachmentUploads([file('a', MB), file('b', MB)], 0, limits), {
      upload: async (candidate) => {
        if (candidate.id === 'a') throw new Error('network down');
      },
    });
    expect(report.uploaded).toEqual(['b']);
    expect(report.failed).toEqual([{ id: 'a', filename: 'a.png', message: 'network down' }]);
  });

  it('uploads nothing when every file was refused', async () => {
    let called = 0;
    const report = await runAttachmentUploads(
      planAttachmentUploads([file('big', 30 * MB)], 0, limits),
      {
        upload: async () => {
          called += 1;
        },
      },
    );
    expect(called).toBe(0);
    expect(report).toEqual({ uploaded: [], failed: [] });
  });
});
