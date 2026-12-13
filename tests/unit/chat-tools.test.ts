import { describe, expect, it, vi } from "vitest";
import {
  ConverseToolRegistry,
  isValidTimeZone,
  textChatTools,
  type ConverseTool,
} from "@/lib/chat/tools";
import { CurrentDateTimeTool } from "@/lib/chat/tools/current-datetime-tool";

const ctx = { timeZone: "Asia/Tokyo" };

function fakeTool(name: string, run: ConverseTool["run"]): ConverseTool {
  return { name, spec: { name, inputSchema: { json: { type: "object" } } }, run };
}

describe("ConverseToolRegistry", () => {
  it("builds toolConfig from every registered tool", () => {
    const registry = new ConverseToolRegistry()
      .register(fakeTool("a", () => ({ content: {} })))
      .register(fakeTool("b", () => ({ content: {} })));
    expect(registry.names).toEqual(["a", "b"]);
    expect(registry.toolConfig?.tools?.map((t) => t.toolSpec?.name)).toEqual(["a", "b"]);
  });

  it("returns no toolConfig when empty (Converse rejects an empty tools list)", () => {
    expect(new ConverseToolRegistry().toolConfig).toBeUndefined();
  });

  it("rejects duplicate names and a name that differs from the spec", () => {
    const registry = new ConverseToolRegistry().register(fakeTool("a", () => ({ content: {} })));
    expect(() => registry.register(fakeTool("a", () => ({ content: {} })))).toThrow(/already registered/);
    const mismatched = { ...fakeTool("x", () => ({ content: {} })), name: "y" };
    expect(() => registry.register(mismatched)).toThrow(/does not match/);
  });

  it("dispatches by name and passes input + context", async () => {
    const run = vi.fn(() => ({ content: { ok: true } }));
    const registry = new ConverseToolRegistry().register(fakeTool("a", run));
    await expect(registry.invoke("a", { q: 1 }, ctx)).resolves.toEqual({ content: { ok: true } });
    expect(run).toHaveBeenCalledWith({ q: 1 }, ctx);
  });

  it("turns unknown tools and thrown errors into error results", async () => {
    const registry = new ConverseToolRegistry().register(
      fakeTool("boom", () => {
        throw new Error("kaput");
      })
    );
    await expect(registry.invoke("nope", {}, ctx)).resolves.toMatchObject({ isError: true });
    const out = await registry.invoke("boom", {}, ctx);
    expect(out.isError).toBe(true);
    expect(JSON.stringify(out.content)).toContain("kaput");
  });

  it("treats non-object input as no arguments", async () => {
    const run = vi.fn(() => ({ content: {} }));
    await new ConverseToolRegistry().register(fakeTool("a", run)).invoke("a", "junk", ctx);
    expect(run).toHaveBeenCalledWith({}, ctx);
  });
});

describe("CurrentDateTimeTool", () => {
  const tool = new CurrentDateTimeTool();

  it("is registered in the text chat tools", () => {
    expect(textChatTools.names).toContain(tool.name);
  });

  it("defaults to the user's timezone from the context", () => {
    const out = tool.run({}, ctx);
    expect(out.isError).toBeUndefined();
    expect(out.content).toMatchObject({ timezone: "Asia/Tokyo", utc_offset: "+09:00" });
    expect((out.content as { datetime: string }).datetime).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/
    );
  });

  it("uses an explicit timezone and reports UTC as +00:00", () => {
    expect(tool.run({ timezone: "UTC" }, ctx).content).toMatchObject({
      timezone: "UTC",
      utc_offset: "+00:00",
    });
  });

  it("matches the real clock", () => {
    const out = tool.run({ timezone: "UTC" }, ctx).content as { datetime: string };
    const diff = Math.abs(Date.parse(out.datetime) - Date.now());
    expect(diff).toBeLessThan(5_000);
  });

  it("returns an error result for an unknown timezone", () => {
    const out = tool.run({ timezone: "Mars/Olympus" }, ctx);
    expect(out.isError).toBe(true);
  });

  it("validates IANA timezones", () => {
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
    expect(isValidTimeZone(42)).toBe(false);
  });
});
