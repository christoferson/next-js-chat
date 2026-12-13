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

export function useModelSettings() {
  const [models, setModels] = useState<ModelSpec[]>([]);
  const [modelId, setModelId] = useState("");
  const [settingsByModel, setSettingsByModel] = useState<Record<string, ChatSettings>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((data) => {
        setModels(data.models);
        setModelId(data.default);
      })
      .catch(() => setLoadError("Failed to load model list"));
    setSettingsByModel(loadSettings());
  }, []);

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
