"use client";

import { useId } from "react";
import { LanguageCombobox } from "@/components/apps/LanguageCombobox";
import { addLanguage, languageLabel, MAX_APP_LANGUAGES } from "@/lib/apps/languages";

interface LanguagePickerProps {
  value: string[];
  onChange: (codes: string[]) => void;
}

/** Search-and-add list of the languages an app supports, with removable selections. */
export function LanguagePicker({ value, onChange }: LanguagePickerProps) {
  const limitId = useId();
  const full = value.length >= MAX_APP_LANGUAGES;

  return (
    <div className="space-y-2">
      <LanguageCombobox
        label="Supported languages"
        placeholder="Type a language name or code, e.g. Swedish or sv-SE"
        exclude={value}
        disabled={full}
        describedBy={limitId}
        onSelect={(code) => onChange(addLanguage(value, code))}
        inputClassName="rounded-xl px-3"
      />
      <p id={limitId} role="status" className="text-sm text-ink-muted">{full ? `Maximum of ${MAX_APP_LANGUAGES} languages selected. Remove one to add another.` : `${value.length} of ${MAX_APP_LANGUAGES} languages selected.`}</p>
      <p className="text-sm text-ink-muted">{value.length ? "Selected languages:" : "Unknown — add the languages your app supports."}</p>
      <div className="flex flex-wrap gap-2">{value.map((code) => <button type="button" key={code} onClick={() => onChange(value.filter((item) => item !== code))} className="rounded-full border border-hairline-strong px-3 py-1 text-sm" aria-label={`Remove ${languageLabel(code)}`}>{languageLabel(code)} ×</button>)}</div>
    </div>
  );
}
