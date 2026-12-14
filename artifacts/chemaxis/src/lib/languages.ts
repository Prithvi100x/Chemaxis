export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "zh", label: "Chinese (Simplified)" },
  { code: "ar", label: "Arabic" },
  { code: "de", label: "German" },
  { code: "fr", label: "French" },
] as const;

export const LANGUAGE_LABELS: Record<string, string> = Object.fromEntries(LANGUAGES.map(l => [l.code, l.label]));
