import AppHeader from "../components/app-header";
import VoiceClient from "./voice-client";

export const dynamic = "force-dynamic";

export default function VoicePage() {
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader here="Voice conversation" />
      <VoiceClient />
    </div>
  );
}
