import type { FeedSummary } from "./types";

const statePriority: Record<FeedSummary["state"], number> = {
  FAILED: 100,
  ASKING: 90,
  RUNNING: 75,
  EDITING: 70,
  READING: 60,
  PLANNING: 50,
  STARTING: 45,
  DONE: 20,
  IDLE: 0
};

const severityPriority = {
  critical: 40,
  warning: 20,
  info: 0
};

export function selectVisibleFeeds(feeds: FeedSummary[], visibleCount: number): FeedSummary[] {
  if (feeds.length <= visibleCount) {
    return feeds;
  }

  return [...feeds]
    .sort((left, right) => scoreFeed(right) - scoreFeed(left) || right.lastActivityAt - left.lastActivityAt || left.cameraId.localeCompare(right.cameraId))
    .slice(0, visibleCount);
}

function scoreFeed(feed: FeedSummary): number {
  const incidentScore = feed.incidents.reduce((max, incident) => Math.max(max, severityPriority[incident.severity]), 0);
  const activityValue = feed.activity.value <= 1 ? feed.activity.value * 100 : feed.activity.value;
  return statePriority[feed.state] + incidentScore + Math.min(25, activityValue / 4);
}
