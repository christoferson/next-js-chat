import { defaultSystemPrompt } from "@/lib/config";
import AppHeader from "../components/app-header";
import ChatClient from "./chat-client";

export const dynamic = "force-dynamic";

export default function TextPage() {
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader here="Text chat" />
      <ChatClient systemPrompt={defaultSystemPrompt} />
    </div>
  );
}
