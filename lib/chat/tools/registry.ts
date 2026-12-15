import type { ToolConfiguration } from "@aws-sdk/client-bedrock-runtime";
import type { FunctionTool } from "openai/resources/responses/responses";
import type { ConverseTool, ToolContext, ToolOutput } from "./types";

// Holds the tools offered to the model: builds the Converse toolConfig from them and
// dispatches each toolUse to the matching tool by name (pattern from the AWS
// Converse tool-use example: unknown tools get an error result, never an exception).
export class ConverseToolRegistry {
  private readonly tools = new Map<string, ConverseTool>();

  register(tool: ConverseTool): this {
    if (tool.name !== tool.spec.name) {
      throw new Error(`Tool name "${tool.name}" does not match its spec name "${tool.spec.name}"`);
    }
    if (this.tools.has(tool.name)) throw new Error(`Tool "${tool.name}" is already registered`);
    this.tools.set(tool.name, tool);
    return this;
  }

  get size(): number {
    return this.tools.size;
  }

  get names(): string[] {
    return [...this.tools.keys()];
  }

  // Undefined when no tools are registered (Converse rejects an empty tools list).
  get toolConfig(): ToolConfiguration | undefined {
    if (this.tools.size === 0) return undefined;
    return { tools: [...this.tools.values()].map((t) => ({ toolSpec: t.spec })) };
  }

  // Same tools as OpenAI Responses API function tools (Bedrock Mantle chat).
  get functionTools(): FunctionTool[] {
    return [...this.tools.values()].map((t) => ({
      type: "function",
      name: t.name,
      description: t.spec.description ?? null,
      parameters: ((t.spec.inputSchema as { json?: unknown } | undefined)?.json ?? {
        type: "object",
        properties: {},
      }) as Record<string, unknown>,
      strict: false,
    }));
  }

  async invoke(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutput> {
    const tool = this.tools.get(name);
    if (!tool) {
      return { content: { error: `Unknown tool: ${name}` }, isError: true };
    }
    const args =
      input && typeof input === "object" && !Array.isArray(input)
        ? (input as Record<string, unknown>)
        : {};
    try {
      return await tool.run(args, ctx);
    } catch (err) {
      console.error(`[tools] ${name} failed:`, err);
      return {
        content: { error: `Tool ${name} failed: ${err instanceof Error ? err.message : String(err)}` },
        isError: true,
      };
    }
  }
}
