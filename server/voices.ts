// Nova Sonic voice IDs (aws/docs/nova-sonic/nova-2-5-sonic.md, from
// sonic-language-support.html). Shared by the voice bridge (validation) and the
// voice UI (dropdown) — pure data, safe to import from client components.
// Polyglot voices speak every supported language; the others are tied to their locale.

export interface VoiceOption {
  id: string;
  name: string;
  locale: string;
  gender: "feminine" | "masculine";
  polyglot: boolean;
}

export const VOICES: VoiceOption[] = [
  { id: "tiffany", name: "Tiffany", locale: "en-US", gender: "feminine", polyglot: true },
  { id: "matthew", name: "Matthew", locale: "en-US", gender: "masculine", polyglot: true },
  { id: "amy", name: "Amy", locale: "en-GB", gender: "feminine", polyglot: false },
  { id: "olivia", name: "Olivia", locale: "en-AU", gender: "feminine", polyglot: false },
  { id: "kiara", name: "Kiara", locale: "en-IN / hi-IN", gender: "feminine", polyglot: false },
  { id: "arjun", name: "Arjun", locale: "en-IN / hi-IN", gender: "masculine", polyglot: false },
  { id: "ambre", name: "Ambre", locale: "fr-FR", gender: "feminine", polyglot: false },
  { id: "florian", name: "Florian", locale: "fr-FR", gender: "masculine", polyglot: false },
  { id: "beatrice", name: "Beatrice", locale: "it-IT", gender: "feminine", polyglot: false },
  { id: "lorenzo", name: "Lorenzo", locale: "it-IT", gender: "masculine", polyglot: false },
  { id: "tina", name: "Tina", locale: "de-DE", gender: "feminine", polyglot: false },
  { id: "lennart", name: "Lennart", locale: "de-DE", gender: "masculine", polyglot: false },
  { id: "lupe", name: "Lupe", locale: "es-US", gender: "feminine", polyglot: false },
  { id: "carlos", name: "Carlos", locale: "es-US", gender: "masculine", polyglot: false },
  { id: "carolina", name: "Carolina", locale: "pt-BR", gender: "feminine", polyglot: false },
  { id: "leo", name: "Leo", locale: "pt-BR", gender: "masculine", polyglot: false },
];

export const DEFAULT_VOICE_ID = "tiffany";

export function findVoice(id: string | undefined): VoiceOption | undefined {
  return VOICES.find((v) => v.id === id);
}
