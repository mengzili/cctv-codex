import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectFeedGrid } from "../src/grid.js";

describe("selectFeedGrid", () => {
  const cases = [
    [1, 1, 1, 1, 0],
    [4, 4, 2, 4, 0],
    [5, 6, 3, 5, 0],
    [9, 9, 3, 9, 0],
    [16, 16, 4, 16, 0],
    [20, 16, 4, 16, 4]
  ].map(([feedCount, capacity, columns, visibleCount, overflowCount]) => ({
    name: `selects a ${feedCount} feed layout`,
    feedCount,
    capacity,
    columns,
    visibleCount,
    overflowCount
  }));

  for (const item of cases) {
    it(item.name, () => {
      const layout = selectFeedGrid(item.feedCount);
      assert.deepEqual(
        {
          capacity: layout.capacity,
          columns: layout.columns,
          visibleCount: layout.visibleCount,
          overflowCount: layout.overflowCount
        },
        {
          capacity: item.capacity,
          columns: item.columns,
          visibleCount: item.visibleCount,
          overflowCount: item.overflowCount
        }
      );
    });
  }
});
