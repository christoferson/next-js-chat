import AppHeader from "../components/app-header";
import VisionClient from "./vision-client";

export const dynamic = "force-dynamic";

export default function VisionPage() {
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader here="Image reasoning" />
      <VisionClient />
    </div>
  );
}
