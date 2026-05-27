import React, { useEffect, useMemo, useReducer, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { keyboardModeReducer } from "./keyboardMode";
import { selectFeedGrid } from "./grid";
import { selectVisibleFeeds } from "./feedVisibility";
import type { CctvState, FeedSummary, GaugeValue, Incident, Keyword } from "./types";

type HostMessage =
  | { type: "hello"; hostId: string; protocolVersion: 1 }
  | { type: "session.created"; requestId: string; sessionId: string; feedId: string }
  | { type: "session.error"; requestId?: string; sessionId?: string; message: string }
  | { type: "feed.summary"; summary: FeedSummary }
  | { type: "terminal.frame"; frame: { sessionId: string; text: string } }
  | { type: "feed.removed"; feedId: string };

const hostUrl = "ws://127.0.0.1:1978";
const defaultWorkspace = "C:\\codes\\cctv-codex";

const stateTone: Record<CctvState, string> = {
  STARTING: "#7dd3fc",
  READING: "#93c5fd",
  PLANNING: "#c4b5fd",
  EDITING: "#fde68a",
  RUNNING: "#86efac",
  ASKING: "#f9a8d4",
  FAILED: "#f87171",
  DONE: "#6ee7b7",
  IDLE: "#94a3b8"
};

export default function App() {
  const dimensions = useWindowDimensions();
  const [liveFeeds, setLiveFeeds] = useState<FeedSummary[]>([]);
  const [hostState, setHostState] = useState<"connecting" | "online" | "offline">("connecting");
  const [hostSocket, setHostSocket] = useState<WebSocket | null>(null);
  const feeds = liveFeeds.length > 0 ? liveFeeds : buildMockFeeds(hostState === "online" ? 0 : 20);
  const [keyboardMode, dispatchKeyboardMode] = useReducer(keyboardModeReducer, {
    focusedFeedId: feeds[0]?.feedId ?? null,
    rawTerminalFeedId: null
  });
  const [expandedIncidentIds, setExpandedIncidentIds] = useState<ReadonlySet<string>>(new Set());
  const layout = useMemo(() => selectFeedGrid(feeds.length), [feeds.length]);
  const visibleFeeds = selectVisibleFeeds(feeds, layout.visibleCount);
  const feedIds = visibleFeeds.map((feed) => feed.feedId);
  const columns = dimensions.width < 720 ? Math.min(2, layout.columns) : layout.columns;
  const tileBasis = `${100 / columns}%`;

  useEffect(() => {
    const socket = new WebSocket(hostUrl);
    setHostSocket(socket);
    socket.onopen = () => setHostState("online");
    socket.onclose = () => {
      setHostState("offline");
      setHostSocket(null);
    };
    socket.onerror = () => setHostState("offline");
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as HostMessage;
      if (message.type === "feed.summary") {
        setLiveFeeds((current) => upsertFeed(current, message.summary));
      } else if (message.type === "feed.removed") {
        setLiveFeeds((current) => current.filter((feed) => feed.feedId !== message.feedId));
      }
    };

    return () => socket.close();
  }, []);

  useEffect(() => {
    if (!hostSocket || hostState !== "online" || liveFeeds.length === 0) {
      return;
    }

    const cols = Math.max(80, Math.round(160 / Math.max(1, columns)));
    const rows = Math.max(24, Math.round(dimensions.height / 24));
    for (const feed of visibleFeeds) {
      hostSocket.send(
        JSON.stringify({
          type: "session.resize",
          sessionId: feed.sessionId,
          cols,
          rows
        })
      );
    }
  }, [columns, dimensions.height, feedIds.join("|"), hostSocket, hostState, liveFeeds.length]);

  useEffect(() => {
    const target = globalThis as typeof globalThis & {
      window?: {
        addEventListener?: (type: string, listener: (event: KeyboardEvent) => void) => void;
        removeEventListener?: (type: string, listener: (event: KeyboardEvent) => void) => void;
      };
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (keyboardMode.rawTerminalFeedId && event.key !== "Tab" && event.key !== "Escape") {
        const rawFeed = visibleFeeds.find((feed) => feed.feedId === keyboardMode.rawTerminalFeedId);
        if (rawFeed) {
          const data = encodeKey(event);
          if (data) {
            hostSocket?.send(
              JSON.stringify({
                type: "session.input",
                sessionId: rawFeed.sessionId,
                data
              })
            );
          }
          event.preventDefault();
        }
        return;
      }

      if (event.key !== "Tab" && event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      dispatchKeyboardMode({ type: "key", key: event.key, feedIds });
    };

    target.window?.addEventListener?.("keydown", onKeyDown);
    return () => target.window?.removeEventListener?.("keydown", onKeyDown);
  }, [feedIds.join("|"), hostSocket, keyboardMode.rawTerminalFeedId, visibleFeeds]);

  const createSession = () => {
    hostSocket?.send(
      JSON.stringify({
        type: "session.create",
        requestId: `request-${Date.now()}`,
        workspace: defaultWorkspace,
        cols: 120,
        rows: 36
      })
    );
  };

  const focusFeed = (feedId: string) => {
    dispatchKeyboardMode({ type: "focus", feedId });
    hostSocket?.send(JSON.stringify({ type: "feed.focus", feedId }));
  };

  const stopFeed = (sessionId: string) => {
    hostSocket?.send(JSON.stringify({ type: "session.stop", sessionId }));
    setLiveFeeds((current) => current.filter((feed) => feed.sessionId !== sessionId));
  };

  const toggleIncident = (incidentId: string) => {
    setExpandedIncidentIds((current) => {
      const next = new Set(current);
      if (next.has(incidentId)) {
        next.delete(incidentId);
      } else {
        next.add(incidentId);
      }
      return next;
    });
  };

  return React.createElement(
    View,
    { style: styles.shell },
    React.createElement(
      View,
      { style: styles.header },
      React.createElement(
        View,
        null,
        React.createElement(Text, { style: styles.eyebrow }, "CODEX CCTV"),
        React.createElement(Text, { style: styles.title }, "Security Monitor")
      ),
      React.createElement(
        View,
        { style: styles.headerStats },
        React.createElement(Text, { style: styles.headerStat }, hostState.toUpperCase()),
        React.createElement(Text, { style: styles.headerStat }, `${visibleFeeds.length}/${feeds.length} feeds`),
        React.createElement(Text, { style: styles.headerStat }, `${layout.capacity}-view grid`),
        React.createElement(Text, { style: styles.headerStat }, keyboardMode.rawTerminalFeedId ? "RAW TERMINAL" : "SCAN MODE"),
        React.createElement(
          Pressable,
          { onPress: createSession, style: [styles.headerStat, styles.commandButton] },
          React.createElement(Text, { style: styles.commandButtonText }, "START CODEX")
        )
      )
    ),
    React.createElement(
      ScrollView,
      { contentContainerStyle: styles.gridScroll },
      React.createElement(
        View,
        { style: styles.grid },
        visibleFeeds.map((feed) =>
          React.createElement(FeedTile, {
            key: feed.feedId,
            feed,
            basis: tileBasis,
            focused: keyboardMode.focusedFeedId === feed.feedId,
            rawMode: keyboardMode.rawTerminalFeedId === feed.feedId,
            expandedIncidentIds,
            onFocus: () => focusFeed(feed.feedId),
            onStop: () => stopFeed(feed.sessionId),
            onToggleIncident: toggleIncident
          })
        ),
        layout.overflowCount > 0
          ? React.createElement(
              View,
              { style: [styles.overflowTile, { flexBasis: tileBasis }] },
              React.createElement(Text, { style: styles.overflowCount }, `+${layout.overflowCount}`),
              React.createElement(Text, { style: styles.overflowLabel }, "feeds queued beyond the 16-camera wall")
            )
          : null
        ,
        feeds.length === 0
          ? React.createElement(
              View,
              { style: styles.emptyWall },
              React.createElement(Text, { style: styles.emptyTitle }, "NO ACTIVE FEEDS"),
              React.createElement(Text, { style: styles.emptyCopy }, "Start a Codex session to bring a camera online.")
            )
          : null
      )
    )
  );
}

function upsertFeed(current: FeedSummary[], next: FeedSummary): FeedSummary[] {
  const index = current.findIndex((feed) => feed.feedId === next.feedId);
  if (index < 0) {
    return [...current, next].sort((left, right) => left.cameraId.localeCompare(right.cameraId));
  }
  const updated = [...current];
  updated[index] = next;
  return updated;
}

function encodeKey(event: KeyboardEvent): string {
  if (event.key === "Enter") {
    return "\r";
  }
  if (event.key === "Backspace") {
    return "\u007f";
  }
  if (event.key.length === 1) {
    return event.key;
  }
  return "";
}

interface FeedTileProps {
  feed: FeedSummary;
  basis: string;
  focused: boolean;
  rawMode: boolean;
  expandedIncidentIds: ReadonlySet<string>;
  onFocus: () => void;
  onStop: () => void;
  onToggleIncident: (incidentId: string) => void;
}

function FeedTile(props: FeedTileProps) {
  const stateColor = stateTone[props.feed.state];
  return React.createElement(
    Pressable,
    {
      onPress: props.onFocus,
      style: [
        styles.tile,
        { flexBasis: props.basis, borderColor: props.focused ? stateColor : "#253244" },
        props.rawMode ? styles.rawTile : null
      ]
    },
    React.createElement(
      View,
      { style: styles.tileTop },
      React.createElement(
        View,
        null,
        React.createElement(Text, { style: styles.cameraId }, props.feed.cameraId),
        React.createElement(Text, { style: styles.repo }, props.feed.repo)
      ),
      React.createElement(
        View,
        { style: styles.tileActions },
        React.createElement(Text, { style: [styles.stateWord, { color: stateColor }] }, props.feed.state),
        React.createElement(
          Pressable,
          { onPress: props.onStop, style: styles.stopButton },
          React.createElement(Text, { style: styles.stopButtonText }, "STOP")
        )
      )
    ),
    React.createElement(Text, { style: [styles.terminal, props.rawMode ? styles.rawTerminal : null] }, props.feed.terminalPreview),
    React.createElement(KeywordCloud, { keywords: props.feed.keywords }),
    React.createElement(
      View,
      { style: styles.gauges },
      React.createElement(GaugeBar, { label: "progress", gauge: props.feed.progress, tone: "#60a5fa" }),
      React.createElement(GaugeBar, { label: "tokens", gauge: props.feed.tokens, tone: "#f59e0b" }),
      React.createElement(GaugeBar, { label: "activity", gauge: props.feed.activity, tone: "#34d399" })
    ),
    React.createElement(
      View,
      { style: styles.incidents },
      props.feed.incidents.map((incident) =>
        React.createElement(IncidentRow, {
          key: incident.id,
          incident,
          bulkText: props.feed.bulkText,
          expanded: props.expandedIncidentIds.has(incident.id),
          onPress: () => props.onToggleIncident(incident.id)
        })
      )
    )
  );
}

function KeywordCloud({ keywords }: { keywords: Keyword[] }) {
  return React.createElement(
    View,
    { style: styles.keywordCloud },
    keywords.map((keyword) =>
      React.createElement(
        Text,
        {
          key: `${keyword.kind}:${keyword.term}`,
          style: [styles.keyword, { opacity: Math.max(0.55, Math.min(1, keyword.weight / 10)) }]
        },
        keyword.term
      )
    )
  );
}

function GaugeBar({ label, gauge, tone }: { label: string; gauge?: GaugeValue; tone: string }) {
  const value = normalizeGaugeValue(gauge?.value ?? 0);
  return React.createElement(
    View,
    { style: styles.gauge },
    React.createElement(
      View,
      { style: styles.gaugeLabelRow },
      React.createElement(Text, { style: styles.gaugeLabel }, label),
      React.createElement(Text, { style: styles.gaugeValue }, gauge?.label ?? `${value}%`)
    ),
    React.createElement(
      View,
      { style: styles.gaugeTrack },
      React.createElement(View, { style: [styles.gaugeFill, { width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: tone }] })
    )
  );
}

function normalizeGaugeValue(value: number): number {
  return Math.round(value <= 1 ? value * 100 : value);
}

function IncidentRow({
  incident,
  bulkText,
  expanded,
  onPress
}: {
  incident: Incident;
  bulkText?: string;
  expanded: boolean;
  onPress: () => void;
}) {
  const severityStyle =
    incident.severity === "critical" ? styles.incidentCritical : incident.severity === "warning" ? styles.incidentWarning : styles.incidentInfo;
  const expandedText = incident.expandText ? bulkText ?? incident.detail : incident.detail;

  return React.createElement(
    Pressable,
    { onPress, style: [styles.incident, severityStyle] },
    React.createElement(Text, { style: styles.incidentTitle }, incident.title),
    expanded && expandedText ? React.createElement(Text, { style: styles.incidentDetail }, expandedText) : null
  );
}

function buildMockFeeds(count: number): FeedSummary[] {
  const states: CctvState[] = ["RUNNING", "EDITING", "READING", "PLANNING", "ASKING", "DONE", "FAILED", "IDLE"];
  const terms = ["rg", "patch", "tests", "tokens", "stdout", "src/App.ts", "timeout", "review"];

  return Array.from({ length: count }, (_, index) => {
    const state = states[index % states.length];
    const feedNumber = index + 1;
    return {
      feedId: `feed-${feedNumber}`,
      sessionId: `session-${feedNumber}`,
      cameraId: `CAM-${String(feedNumber).padStart(2, "0")}`,
      repo: index % 3 === 0 ? "cctv-codex" : "terminal-host",
      branch: index % 2 === 0 ? "main" : "feature/watchwall",
      state,
      keywords: terms.slice(index % 4, (index % 4) + 4).map((term, keywordIndex) => ({
        term,
        weight: 4 + keywordIndex + (index % 4),
        kind: keywordIndex === 0 ? "command" : keywordIndex === 1 ? "path" : keywordIndex === 2 ? "test" : "term"
      })),
      progress: { value: ((index % 7) + 2) / 9, label: `${Math.min(99, 20 + index * 4)}%` },
      tokens: { value: ((index % 10) + 1) / 11, label: `${8 + index}k` },
      activity: { value: state === "IDLE" ? 0.12 : 0.45 + (index % 5) * 0.1 },
      incidents: buildIncidents(feedNumber, state),
      terminalPreview: [
        `$ codex watch --feed CAM-${String(feedNumber).padStart(2, "0")}`,
        `state=${state.toLowerCase()} elapsed=${Math.round((index + 1) * 1.7)}m`,
        index % 3 === 0 ? "tool: apply_patch completed" : "stdout: scanning workspace context",
        index % 5 === 0 ? "warning: token budget above threshold" : "tests: pending"
      ].join("\n"),
      bulkText:
        "Expanded incident payload includes the last raw terminal block, matching keywords, recent tool calls, and operator notes for triage without leaving the camera wall.",
      elapsedMs: (index + 1) * 103000,
      lastActivityAt: Date.now() - index * 45000,
      updatedAt: Date.now()
    };
  });
}

function buildIncidents(feedNumber: number, state: CctvState): Incident[] {
  const incidents: Incident[] = [];

  if (state === "FAILED") {
    incidents.push({
      id: `incident-${feedNumber}-failed`,
      severity: "critical",
      title: "Run entered FAILED state",
      detail: "The latest command returned a non-zero exit code and needs operator review.",
      createdAt: Date.now(),
      expandText: true
    });
  }

  if (feedNumber % 5 === 0) {
    incidents.push({
      id: `incident-${feedNumber}-tokens`,
      severity: "warning",
      title: "Token budget nearing limit",
      detail: "Context pressure is high; consider summarizing stale terminal history.",
      createdAt: Date.now(),
      expandText: true
    });
  }

  if (incidents.length === 0) {
    incidents.push({
      id: `incident-${feedNumber}-nominal`,
      severity: "info",
      title: "No active alarms",
      createdAt: Date.now()
    });
  }

  return incidents;
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: "#071013"
  },
  header: {
    borderBottomColor: "#1f3332",
    borderBottomWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0b1619"
  },
  eyebrow: {
    color: "#8ad6c9",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0
  },
  title: {
    color: "#e5f7f3",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 0
  },
  headerStats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "flex-end"
  },
  headerStat: {
    color: "#bfd7d1",
    backgroundColor: "#132427",
    borderColor: "#274548",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 12
  },
  commandButton: {
    backgroundColor: "#1c3f3a"
  },
  commandButtonText: {
    color: "#e7fff7",
    fontSize: 12,
    fontWeight: "800"
  },
  gridScroll: {
    padding: 8
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap"
  },
  tile: {
    minHeight: 292,
    borderWidth: 1,
    padding: 10,
    backgroundColor: "#0d171b"
  },
  rawTile: {
    backgroundColor: "#111509"
  },
  tileTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8
  },
  tileActions: {
    alignItems: "flex-end",
    gap: 5,
    flexShrink: 1
  },
  cameraId: {
    color: "#e4f2ef",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0
  },
  repo: {
    color: "#88a6a0",
    fontSize: 11
  },
  stateWord: {
    fontSize: 26,
    fontWeight: "900",
    letterSpacing: 0,
    textAlign: "right",
    flexShrink: 1
  },
  stopButton: {
    borderColor: "#7f1d1d",
    borderWidth: 1,
    backgroundColor: "#2b1214",
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  stopButtonText: {
    color: "#fecaca",
    fontSize: 10,
    fontWeight: "800"
  },
  terminal: {
    minHeight: 78,
    marginTop: 10,
    padding: 9,
    color: "#b8f5c3",
    backgroundColor: "#050809",
    borderColor: "#1d3a2a",
    borderWidth: 1,
    fontFamily: "monospace",
    fontSize: 11,
    lineHeight: 15
  },
  rawTerminal: {
    color: "#faffc7",
    borderColor: "#d4d45f"
  },
  keywordCloud: {
    minHeight: 54,
    marginTop: 9,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    alignContent: "flex-start"
  },
  keyword: {
    color: "#d7fff4",
    backgroundColor: "#173030",
    borderColor: "#2e5a55",
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontSize: 11
  },
  gauges: {
    marginTop: 8,
    gap: 7
  },
  gauge: {
    gap: 3
  },
  gaugeLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between"
  },
  gaugeLabel: {
    color: "#8fa9a4",
    fontSize: 10,
    textTransform: "uppercase"
  },
  gaugeValue: {
    color: "#d7e9e5",
    fontSize: 10
  },
  gaugeTrack: {
    height: 6,
    backgroundColor: "#172327"
  },
  gaugeFill: {
    height: 6
  },
  incidents: {
    marginTop: 10,
    gap: 6
  },
  incident: {
    borderLeftWidth: 3,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "#101d20"
  },
  incidentInfo: {
    borderLeftColor: "#60a5fa"
  },
  incidentWarning: {
    borderLeftColor: "#f59e0b"
  },
  incidentCritical: {
    borderLeftColor: "#ef4444"
  },
  incidentTitle: {
    color: "#e6f2ee",
    fontSize: 11,
    fontWeight: "700"
  },
  incidentDetail: {
    color: "#aec4be",
    fontSize: 11,
    marginTop: 5,
    lineHeight: 15
  },
  overflowTile: {
    minHeight: 292,
    padding: 14,
    backgroundColor: "#111827",
    borderColor: "#334155",
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center"
  },
  overflowCount: {
    color: "#f8fafc",
    fontSize: 42,
    fontWeight: "900"
  },
  overflowLabel: {
    color: "#cbd5e1",
    fontSize: 13,
    textAlign: "center",
    maxWidth: 220
  },
  emptyWall: {
    minHeight: 360,
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    borderColor: "#244243",
    borderWidth: 1,
    backgroundColor: "#0a1316",
    padding: 18
  },
  emptyTitle: {
    color: "#e6f7f3",
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: 0
  },
  emptyCopy: {
    color: "#9eb8b2",
    fontSize: 13,
    marginTop: 8
  }
});
