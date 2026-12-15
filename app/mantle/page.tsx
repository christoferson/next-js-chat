import { defaultSystemPrompt } from "@/lib/config";
import AppHeader from "../components/app-header";
import ChatClient from "../text/chat-client";

export const dynamic = "force-dynamic";

// Text chat over Bedrock Mantle (OpenAI-compatible Responses API) — see /api/mantle-chat.
export default function MantlePage() {
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader here="OpenAI-compatible chat (Mantle)" />
      <ChatClient
        systemPrompt={defaultSystemPrompt}
        apiPath="/api/mantle-chat"
        modelsPath="/api/mantle-models"
        tools={false}
      />
    </div>
  );
}
