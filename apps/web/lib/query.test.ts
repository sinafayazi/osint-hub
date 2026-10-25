import { describe, expect, it } from "vitest";
import { mergeQuery, pickQuery } from "./query";

describe("query parts", () => {
  it("reads only its own keys", () => {
    expect(pickQuery("?l=aircraft&a.type=H60&s.state=moving", "a.").toString()).toBe("type=H60");
  });
  it("replaces its own keys and keeps the rest", () => {
    expect(mergeQuery("?l=aircraft&a.type=H60&a.mil=1&s.state=moving", "a.", "mil=1")).toBe("l=aircraft&s.state=moving&a.mil=1");
  });
  it("clears its part on an empty string", () => {
    expect(mergeQuery("a.type=H60&v=1,2,3", "a.", "")).toBe("v=1%2C2%2C3");
  });
});
