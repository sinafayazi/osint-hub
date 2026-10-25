import { describe, expect, it } from "vitest";
import { sanctionsQuery } from "./index";

describe("sanctionsQuery", () => {
  it("makes every word a quoted prefix term on name/aliases", () => {
    expect(sanctionsQuery("Ali Khamenei")).toBe('{name aliases} : ("Ali"* "Khamenei"*)');
  });
  it("drops punctuation, quotes and one-letter words so FTS syntax can't be injected", () => {
    expect(sanctionsQuery('a "x" OR name:*')).toBe('{name aliases} : ("OR"* "name"*)');
    expect(sanctionsQuery("!!")).toBeNull();
  });
  it("keeps Persian words", () => expect(sanctionsQuery("علی خامنه‌ای")).toContain('"علی"*'));
});
