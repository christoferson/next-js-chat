// Tools the model can call in the text chat (Bedrock Converse tool use).
// To add a tool: create `<what-it-does>-tool.ts` implementing ConverseTool (./types.ts)
// and register it below — the chat route needs no changes.
import { CurrentDateTimeTool } from "./current-datetime-tool";
import { ConverseToolRegistry } from "./registry";

export const textChatTools = new ConverseToolRegistry().register(new CurrentDateTimeTool());

export { isValidTimeZone } from "./current-datetime-tool";
export { ConverseToolRegistry } from "./registry";
export type { ConverseTool, ToolContext, ToolJson, ToolOutput } from "./types";
