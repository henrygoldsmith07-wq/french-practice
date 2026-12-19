// The activity heatmap must show seven consecutive LOCAL days per column.
// Stepping back a fixed 86400000 ms skips a day after spring-forward: in
// America/New_York, the week ending 2026-03-09 loses 2026-03-08.
process.env.TZ = 'America/New_York';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { heatmapWeeks } from '../src/lib/memory.js';

describe('heatmap calendar days across DST', () => {
  it('shows seven consecutive local days ending today', () => {
    const now = new Date(2026, 2, 9, 0, 30); // just after the spring-forward
    const grid = heatmapWeeks({}, 1, now);
    const days = grid[0].map((cell) => cell.day);
    assert.deepEqual(days, [
      '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06',
      '2026-03-07', '2026-03-08', '2026-03-09',
    ]);
  });
});
