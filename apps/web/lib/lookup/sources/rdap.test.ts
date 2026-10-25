import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { entityNames, rdapEvent } = await import("./rdap");

const doc = {
  events: [{ eventAction: "registration", eventDate: "2014-01-26T11:05:37Z" }],
  entities: [
    { roles: ["registrar"], vcardArray: ["vcard", [["fn", {}, "text", "GoDaddy.com, LLC"]]] as never,
      entities: [{ roles: ["abuse"], vcardArray: ["vcard", [["fn", {}, "text", "Abuse Desk"]]] as never }] },
  ],
};

describe("rdap helpers", () => {
  it("finds entity names by role, including nested ones", () => {
    expect(entityNames(doc, "registrar")).toEqual(["GoDaddy.com, LLC"]);
    expect(entityNames(doc, "abuse")).toEqual(["Abuse Desk"]);
    expect(entityNames(doc, "registrant")).toEqual([]);
  });
  it("reads event dates", () => expect(rdapEvent(doc, "registration")).toBe("2014-01-26"));
});
