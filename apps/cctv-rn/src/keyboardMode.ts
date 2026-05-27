export interface KeyboardModeState {
  focusedFeedId: string | null;
  rawTerminalFeedId: string | null;
}

export type KeyboardModeAction =
  | { type: "focus"; feedId: string | null }
  | { type: "key"; key: "Tab" | "Escape" | string; feedIds: string[] };

export const initialKeyboardMode: KeyboardModeState = {
  focusedFeedId: null,
  rawTerminalFeedId: null
};

export function keyboardModeReducer(state: KeyboardModeState, action: KeyboardModeAction): KeyboardModeState {
  if (action.type === "focus") {
    return {
      focusedFeedId: action.feedId,
      rawTerminalFeedId: action.feedId === state.rawTerminalFeedId ? state.rawTerminalFeedId : null
    };
  }

  if (action.key === "Escape") {
    return state.rawTerminalFeedId ? { ...state, rawTerminalFeedId: null } : state;
  }

  if (action.key !== "Tab" || action.feedIds.length === 0) {
    return state;
  }

  if (state.focusedFeedId && !state.rawTerminalFeedId) {
    return { ...state, rawTerminalFeedId: state.focusedFeedId };
  }

  const currentIndex = state.focusedFeedId ? action.feedIds.indexOf(state.focusedFeedId) : -1;
  const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % action.feedIds.length;

  return {
    focusedFeedId: action.feedIds[nextIndex],
    rawTerminalFeedId: null
  };
}
