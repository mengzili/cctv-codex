import { describe, expect, it } from "vitest";
import { encodeHostMessage, parseUiMessage } from "./index.js";

describe("protocol helpers", () => {
  it("round-trips host messages as JSON", () => {
    expect(
      JSON.parse(
        encodeHostMessage({
          type: "hello",
          hostId: "host-1",
          protocolVersion: 1
        })
      )
    ).toEqual({
      type: "hello",
      hostId: "host-1",
      protocolVersion: 1
    });
  });

  it("parses UI messages with a type field", () => {
    expect(parseUiMessage('{"type":"feed.focus","feedId":"feed-1"}')).toEqual({
      type: "feed.focus",
      feedId: "feed-1"
    });
  });

  it("rejects messages without a type field", () => {
    expect(() => parseUiMessage("{}")).toThrow("Invalid UI message");
  });
});
