import { defaultSystemPrompt } from "@/lib/config";
import ChatClient from "./chat-client";

export const dynamic = "force-dynamic";

export default function TextPage() {
  return <ChatClient systemPrompt={defaultSystemPrompt} />;
}
