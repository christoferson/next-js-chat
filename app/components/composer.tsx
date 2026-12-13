"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { SendIcon } from "./icons";

// Message box shared by the text and image pages. `leading` sits left of the textarea
// (e.g. an attach button); `above` renders between the error line and the box.
export default function Composer({
  value,
  onChange,
  onSend,
  canSend,
  placeholder,
  leading,
  above,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  canSend: boolean;
  placeholder: string;
  leading?: ReactNode;
  above?: ReactNode;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? ownRef;

  // Grow the composer with its content, up to max-h (then it scrolls).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, ref]);

  return (
    <>
      {above}
      <form
        className="flex items-end gap-2 rounded-2xl border border-line bg-card p-2 pl-4 shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSend();
        }}
      >
        {leading}
        <textarea
          ref={ref}
          rows={1}
          className="max-h-48 flex-1 resize-none bg-transparent py-1.5 text-ink outline-none placeholder:text-muted focus:outline-none focus-visible:outline-none"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // isComposing: don't send while an IME (e.g. Japanese) is mid-composition
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
          placeholder={placeholder}
          autoFocus
        />
        <button
          type="submit"
          aria-label="Send"
          className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-accent-solid text-[16px] text-white transition hover:brightness-110 disabled:opacity-40"
          disabled={!canSend}
          autoComplete="off"
        >
          <SendIcon />
        </button>
      </form>
    </>
  );
}
