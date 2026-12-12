import type { Metadata } from "next";
import { themeInitScript } from "./components/theme-toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Assistant",
  description: "Internal voice & text AI assistant",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme is set by themeInitScript before hydration, hence the warning opt-out.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-body antialiased">{children}</body>
    </html>
  );
}
