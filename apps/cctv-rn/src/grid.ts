export type GridCapacity = 1 | 2 | 4 | 6 | 9 | 12 | 16;

export interface FeedGridLayout {
  feedCount: number;
  capacity: GridCapacity;
  columns: number;
  rows: number;
  visibleCount: number;
  overflowCount: number;
}

const GRID_STEPS: Array<{ capacity: GridCapacity; columns: number; rows: number }> = [
  { capacity: 1, columns: 1, rows: 1 },
  { capacity: 2, columns: 2, rows: 1 },
  { capacity: 4, columns: 2, rows: 2 },
  { capacity: 6, columns: 3, rows: 2 },
  { capacity: 9, columns: 3, rows: 3 },
  { capacity: 12, columns: 4, rows: 3 },
  { capacity: 16, columns: 4, rows: 4 }
];

export function selectFeedGrid(feedCount: number): FeedGridLayout {
  const normalizedCount = Math.max(0, Math.floor(feedCount));
  const selected = GRID_STEPS.find((step) => normalizedCount <= step.capacity) ?? GRID_STEPS[GRID_STEPS.length - 1];
  const visibleCount = Math.min(normalizedCount, selected.capacity);

  return {
    feedCount: normalizedCount,
    capacity: selected.capacity,
    columns: selected.columns,
    rows: selected.rows,
    visibleCount,
    overflowCount: Math.max(0, normalizedCount - selected.capacity)
  };
}
