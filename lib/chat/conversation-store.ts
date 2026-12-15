import type { Message } from "@aws-sdk/client-bedrock-runtime";
import type { ResponseInputItem } from "openai/resources/responses/responses";

// Server-side copy of each text chat's full Bedrock messages (tool records included), so
// later turns can see which tools ran. v1: in memory only, lost on restart (CLAUDE.md:
// conversation history is ephemeral). Swap MemoryConversationStore for a DynamoDB one later.

export interface StoredConversation<T = Message> {
  messages: T[];
  clientCount: number; // how many browser-side messages these messages cover
}

export interface ConversationStore<T = Message> {
  get(chatId: string): StoredConversation<T> | undefined;
  set(chatId: string, conversation: StoredConversation<T>): void;
}

const TTL_MS = 60 * 60 * 1000; // drop chats idle for an hour
const MAX_CHATS = 500; // memory cap; oldest dropped first

class MemoryConversationStore<T> implements ConversationStore<T> {
  private readonly chats = new Map<string, StoredConversation<T> & { expires: number }>();

  get(chatId: string): StoredConversation<T> | undefined {
    const entry = this.chats.get(chatId);
    if (!entry) return undefined;
    if (entry.expires < Date.now()) {
      this.chats.delete(chatId);
      return undefined;
    }
    return entry;
  }

  set(chatId: string, conversation: StoredConversation<T>): void {
    this.chats.delete(chatId); // re-insert so Map order = least recently used first
    this.chats.set(chatId, { ...conversation, expires: Date.now() + TTL_MS });
    while (this.chats.size > MAX_CHATS) {
      this.chats.delete(this.chats.keys().next().value!);
    }
  }
}

export const conversationStore: ConversationStore = new MemoryConversationStore<Message>();
// Mantle (Responses API) chats keep Responses input items instead of Converse messages.
export const mantleConversationStore: ConversationStore<ResponseInputItem> =
  new MemoryConversationStore<ResponseInputItem>();
