"use client";

import type { ModelSpec } from "@/lib/models";
import { ChevronDownIcon } from "./icons";

export default function ModelPicker({
  models,
  value,
  onChange,
  disabled,
}: {
  models: ModelSpec[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="relative">
      <select
        aria-label="Model"
        className="appearance-none rounded-lg border border-line bg-card py-1.5 pr-9 pl-3 text-sm font-medium text-ink hover:border-line-strong disabled:opacity-60"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        autoComplete="off"
      >
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[14px] text-muted" />
    </div>
  );
}
