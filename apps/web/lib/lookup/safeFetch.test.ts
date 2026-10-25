import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { isPrivateIp, safeFetchText } = await import("./safeFetch");

describe("isPrivateIp", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1"])(
    "%s is private", (ip) => expect(isPrivateIp(ip)).toBe(true));
  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "2001:4860:4860::8888"])("%s is public", (ip) => expect(isPrivateIp(ip)).toBe(false));
});

describe("safeFetchText", () => {
  it("refuses internal targets", async () => {
    await expect(safeFetchText("http://127.0.0.1:3100/")).rejects.toThrow(/non-public/);
    await expect(safeFetchText("http://localhost/")).rejects.toThrow(/non-public/);
    await expect(safeFetchText("file:///etc/passwd")).rejects.toThrow(/http/);
  });
});
