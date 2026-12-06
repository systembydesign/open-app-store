"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { languageLabel, LANGUAGES, searchLanguages, type Language } from "@/lib/apps/languages";

const VISIBLE_RESULTS = 50;

interface LanguageComboboxProps {
  /** Accessible name; rendered visually unless `hideLabel` is set. */
  label: string;
  hideLabel?: boolean;
  placeholder: string;
  onSelect: (code: string) => void;
  /** Languages to offer; defaults to every language. */
  options?: readonly Language[];
  /** Codes to leave out of the suggestions, e.g. already selected ones. */
  exclude?: readonly string[];
  /** Label shown in the field while it is not being edited. */
  selectedLabel?: string;
  disabled?: boolean;
  describedBy?: string;
  /** Text for a suggestion; defaults to "Swedish (sv-SE)". */
  optionLabel?: (code: string) => string;
  inputClassName?: string;
}

/**
 * Searchable language field following the WAI-ARIA 1.2 combobox pattern.
 * Matches locale tags, names, regions, and ISO codes; labels read "Swedish (sv-SE)".
 */
export function LanguageCombobox({ label, hideLabel, placeholder, onSelect, options = LANGUAGES, exclude, selectedLabel, disabled, describedBy, optionLabel = languageLabel, inputClassName = "" }: LanguageComboboxProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => searchLanguages(query ?? "", exclude, options), [query, exclude, options]);
  const visible = matches.slice(0, VISIBLE_RESULTS);
  const expanded = open && !disabled;
  const activeIndex = Math.min(active, visible.length - 1);
  const activeOption = expanded ? visible[activeIndex] : undefined;

  function choose(code: string) {
    onSelect(code);
    setQuery(selectedLabel === undefined ? "" : null);
    setActive(0);
    if (selectedLabel !== undefined) setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!expanded) { setOpen(true); return; }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + visible.length) % Math.max(visible.length, 1));
    } else if (event.key === "Enter") {
      // Never submit the surrounding form from the search field.
      event.preventDefault();
      if (activeOption) choose(activeOption.code);
    } else if (event.key === "Escape") {
      if (expanded) { event.preventDefault(); setOpen(false); } else setQuery(null);
    }
  }

  return (
    <div className="relative">
      <label className={hideLabel ? "sr-only" : "mb-2 block text-xs font-medium text-ink"} htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={activeOption ? `${id}-${activeOption.code}` : undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        value={query ?? selectedLabel ?? ""}
        onChange={(event) => { setQuery(event.target.value); setActive(0); setOpen(true); }}
        onFocus={(event) => { setOpen(true); event.target.select(); }}
        onClick={() => setOpen(true)}
        onBlur={() => { setOpen(false); setQuery(null); }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={`h-11 w-full border border-hairline-strong bg-canvas text-sm text-ink placeholder:text-ink-muted transition-[border-color] duration-150 focus:border-accent focus:outline-none disabled:opacity-60 ${inputClassName}`}
      />
      {expanded && (
        <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="absolute z-20 mt-1 max-h-72 w-full min-w-64 overflow-y-auto rounded-xl border border-hairline-strong bg-canvas py-1 text-sm text-ink shadow-lg">
          {visible.map(({ code }, index) => (
            <li
              key={code}
              id={`${id}-${code}`}
              role="option"
              aria-selected={index === activeIndex}
              // Keep focus in the input so typing can continue after a click.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(code)}
              className={`cursor-pointer px-3 py-2 ${index === activeIndex ? "bg-subtle font-medium" : ""}`}
            >
              {optionLabel(code)}
            </li>
          ))}
          {visible.length === 0 && <li role="presentation" className="px-3 py-2 text-ink-muted">No languages match “{(query ?? "").trim()}”.</li>}
          {matches.length > visible.length && <li role="presentation" className="px-3 py-2 text-xs text-ink-muted">Showing {visible.length} of {matches.length}. Keep typing to narrow the list.</li>}
        </ul>
      )}
    </div>
  );
}
