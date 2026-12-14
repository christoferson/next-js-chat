import type { Message } from "@aws-sdk/client-bedrock-runtime";

// Server-side copy of each text chat's full Bedrock messages (tool records included), so
// later turns can see which tools ran. v1: in memory only, lost on restart (CLAUDE.md:
// conversation history is ephemeral). Swap MemoryConversationStore for a DynamoDB one later.

export interface StoredConversation {
  messages: Message[];
  clientCount: number; // how many browser-side messages these messages cover
}

export interface ConversationStore {
  get(chatId: string): StoredConversation | undefined;
  set(chatId: string, conversation: StoredConversation): void;
}

const TTL_MS = 60 * 60 * 1000; // drop chats idle for an hour
const MAX_CHATS = 500; // memory cap; oldest dropped first

class MemoryConversationStore implements ConversationStore {
  private readonly chats = new Map<string, StoredConversation & { expires: number }>();

  get(chatId: string): StoredConversation | undefined {
    const entry = this.chats.get(chatId);
    if (!entry) return undefined;
    if (entry.expires < Date.now()) {
      this.chats.delete(chatId);
      return undefined;
    }
    return entry;
  }

  set(chatId: string, conversation: StoredConversation): void {
    this.chats.delete(chatId); // re-insert so Map order = least recently used first
    this.chats.set(chatId, { ...conversation, expires: Date.now() + TTL_MS });
    while (this.chats.size > MAX_CHATS) {
      this.chats.delete(this.chats.keys().next().value!);
    }
  }
}

export const conversationStore: ConversationStore = new MemoryConversationStore();
