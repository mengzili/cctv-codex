import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { initialKeyboardMode, keyboardModeReducer } from "../src/keyboardMode.js";

describe("keyboardModeReducer", () => {
  it("enters raw terminal mode for the focused feed on Tab", () => {
    const focused = keyboardModeReducer(initialKeyboardMode, { type: "focus", feedId: "feed-1" });

    assert.deepEqual(keyboardModeReducer(focused, { type: "key", key: "Tab", feedIds: ["feed-1", "feed-2"] }), {
      focusedFeedId: "feed-1",
      rawTerminalFeedId: "feed-1"
    });
  });

  it("cycles focus on Tab when already in raw terminal mode", () => {
    const state = { focusedFeedId: "feed-1", rawTerminalFeedId: "feed-1" };

    assert.deepEqual(keyboardModeReducer(state, { type: "key", key: "Tab", feedIds: ["feed-1", "feed-2"] }), {
      focusedFeedId: "feed-2",
      rawTerminalFeedId: null
    });
  });

  it("exits raw terminal mode on Escape without dropping focus", () => {
    const state = { focusedFeedId: "feed-2", rawTerminalFeedId: "feed-2" };

    assert.deepEqual(keyboardModeReducer(state, { type: "key", key: "Escape", feedIds: ["feed-1", "feed-2"] }), {
      focusedFeedId: "feed-2",
      rawTerminalFeedId: null
    });
  });
});
