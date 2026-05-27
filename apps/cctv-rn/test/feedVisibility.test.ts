import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectVisibleFeeds } from "../src/feedVisibility.js";
import type { FeedSummary } from "../src/types.js";

describe("selectVisibleFeeds", () => {
  it("keeps all feeds in original order when there is no overflow", () => {
    const feeds = [buildFeed("CAM-01", "IDLE"), buildFeed("CAM-02", "RUNNING")];
    assert.deepEqual(selectVisibleFeeds(feeds, 4).map((feed) => feed.cameraId), ["CAM-01", "CAM-02"]);
  });

  it("prioritizes highest severity and active feeds when overflowed", () => {
    const feeds = Array.from({ length: 20 }, (_, index) => buildFeed(`CAM-${String(index + 1).padStart(2, "0")}`, "IDLE"));
    feeds[18] = buildFeed("CAM-19", "FAILED", "critical", Date.now() - 10000);
    feeds[19] = buildFeed("CAM-20", "ASKING", "warning", Date.now() - 20000);

    const visible = selectVisibleFeeds(feeds, 16).map((feed) => feed.cameraId);

    assert.equal(visible[0], "CAM-19");
    assert.equal(visible[1], "CAM-20");
    assert.equal(visible.length, 16);
  });
});

function buildFeed(
  cameraId: string,
  state: FeedSummary["state"],
  severity: "info" | "warning" | "critical" = "info",
  lastActivityAt = Date.now()
): FeedSummary {
  return {
    feedId: cameraId,
    sessionId: cameraId,
    cameraId,
    repo: "repo",
    state,
    keywords: [],
    progress: { value: 0 },
    activity: { value: state === "IDLE" ? 0 : 80 },
    incidents: [
      {
        id: `${cameraId}-incident`,
        severity,
        title: "incident",
        createdAt: lastActivityAt
      }
    ],
    terminalPreview: "",
    elapsedMs: 0,
    lastActivityAt,
    updatedAt: lastActivityAt
  };
}
