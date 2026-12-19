"use client";

import { useEffect, useState } from "react";
import type { ChatSettings, ModelSpec } from "@/lib/models";

// Loads the allowed models (/api/models) and keeps per-model inference settings.
// Settings persist in the browser only (no server-side storage); they are shared by the
// text and image pages, so a model behaves the same on both.
const SETTINGS_STORAGE_KEY = "chat-settings";

function loadSettings(): Record<string, ChatSettings> {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

// visionOnly / documentsOnly: list only models that accept images / documents; the default
// model falls back to the first such model when the configured default doesn't.
export function useModelSettings({
  visionOnly = false,
  documentsOnly = false,
  modelsPath = "/api/models",
}: { visionOnly?: boolean; documentsOnly?: boolean; modelsPath?: string } = {}) {
  const [models, setModels] = useState<ModelSpec[]>([]);
  const [modelId, setModelId] = useState("");
  const [settingsByModel, setSettingsByModel] = useState<Record<string, ChatSettings>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch(modelsPath)
      .then((r) => r.json())
      .then((data: { default: string; models: ModelSpec[] }) => {
        const list = data.models.filter(
          (m) => (!visionOnly || m.vision) && (!documentsOnly || m.documents)
        );
        setModels(list);
        setModelId(list.some((m) => m.id === data.default) ? data.default : (list[0]?.id ?? ""));
      })
      .catch(() => setLoadError("Failed to load model list"));
    setSettingsByModel(loadSettings());
  }, [visionOnly, documentsOnly, modelsPath]);

  function updateSettings(next: ChatSettings) {
    setSettingsByModel((cur) => {
      const all = { ...cur, [modelId]: next };
      if (Object.keys(next).length === 0) delete all[modelId];
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(all));
      return all;
    });
  }

  return {
    models,
    modelId,
    setModelId,
    spec: models.find((m) => m.id === modelId),
    settings: settingsByModel[modelId] ?? {},
    updateSettings,
    loadError,
  };
}
