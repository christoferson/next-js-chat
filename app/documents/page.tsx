import AppHeader from "../components/app-header";
import DocumentsClient from "./documents-client";

export const dynamic = "force-dynamic";

export default function DocumentsPage() {
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader here="Document chat" />
      <DocumentsClient />
    </div>
  );
}
