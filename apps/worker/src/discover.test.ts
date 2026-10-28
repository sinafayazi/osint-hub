import { describe, expect, it } from "vitest";
import { assess, subscriberCount } from "./discover";

describe("discovery", () => {
  it("reads Telegram subscriber counts", () => {
    expect(subscriberCount("1.39M")).toBe(1_390_000);
    expect(subscriberCount("12.3K")).toBe(12_300);
    expect(subscriberCount("980")).toBe(980);
    expect(subscriberCount(null)).toBe(0);
  });
  it("scores how much a channel reports conflict, and spots Persian", () => {
    const war = assess([{ text: "Ballistic missile launch reported from Kermanshah, sirens in Haifa" }, { text: "Drone intercepted over Erbil airport tonight" },
      { text: "Good morning everyone, have a nice day and see you soon" }]);
    expect(war.score).toBeCloseTo(2 / 3);
    expect(war.scope).toBe("world");
    expect(assess([{ text: "گزارش انفجار در نزدیکی پایگاه نظامی در کرمانشاه" }]).scope).toBe("iran");
    expect(assess([{ text: "cooking recipes and football results for the whole family" }]).score).toBe(0);
  });
});
