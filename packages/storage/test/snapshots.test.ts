import { describe, expect, it } from 'vitest';
import { SNAPSHOT_LIMIT, pushSnapshot, snapshotKey, snapshotText, type Snapshot } from '../../../apps/web/src/snapshots.js';

const at = (minute: number, text: string): Snapshot => ({ at: minute * 60_000, text });

describe('pushSnapshot', () => {
  it('puts the newest first', () => {
    const list = pushSnapshot([at(1, 'أ')], at(2, 'ب'));
    expect(list.map((snapshot) => snapshot.text)).toEqual(['ب', 'أ']);
  });

  it('does not keep the same text twice in a row', () => {
    const list = pushSnapshot([at(1, 'نفس الكلام')], at(2, 'نفس الكلام'));
    expect(list).toHaveLength(1);
  });

  it('keeps the newest fifty and drops the rest', () => {
    let list: Snapshot[] = [];
    for (let index = 0; index < SNAPSHOT_LIMIT + 10; index += 1) list = pushSnapshot(list, at(index, `نص ${index}`));
    expect(list).toHaveLength(SNAPSHOT_LIMIT);
    expect(list[0]?.text).toBe(`نص ${SNAPSHOT_LIMIT + 9}`);
    expect(list.at(-1)?.text).toBe(`نص 10`);
  });
});

describe('snapshotText', () => {
  it('finds the version by its moment', () => {
    const list = [at(2, 'ب'), at(1, 'أ')];
    expect(snapshotText(list, 60_000)).toBe('أ');
    expect(snapshotText(list, 999)).toBeNull();
  });

  it('keeps one note apart from another', () => {
    expect(snapshotKey('a')).not.toBe(snapshotKey('b'));
  });
});
