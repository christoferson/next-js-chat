"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";

// Copies the reply's raw markdown (what ChatGPT copies too); shows a check for 2s.
export default function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard needs a secure context + permission; nothing useful to show.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : "Copy response"}
      title={copied ? "Copied" : "Copy"}
      className="flex h-7 w-7 items-center justify-center rounded-md text-[14px] text-muted transition-colors hover:bg-accent-soft hover:text-ink"
    >
      {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
    </button>
  );
}
