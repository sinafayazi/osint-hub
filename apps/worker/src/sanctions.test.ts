import { describe, expect, it } from "vitest";
import { parseCsv } from "./sanctions";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas and newlines inside fields", () => {
    const rows = parseCsv('a,b,c\n"x, y","say ""hi""","line1\nline2"\n1,,3');
    expect(rows).toEqual([["a", "b", "c"], ["x, y", 'say "hi"', "line1\nline2"], ["1", "", "3"]]);
  });
  it("ignores a trailing newline and CRLF endings", () => {
    expect(parseCsv("a,b\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
});
