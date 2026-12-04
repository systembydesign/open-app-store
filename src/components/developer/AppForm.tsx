"use client";

import { addLanguage, LANGUAGES, languageName, MAX_APP_LANGUAGES, normalizeLanguages } from "@/lib/apps/languages";
import { normalizeAppPricing } from "@/types/app";

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Check,
  Code2,
  Globe,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { AppIcon } from "@/components/apps/AppIcon";
import { useAuth } from "@/components/auth/AuthProvider";
import { CATEGORY_META, PLATFORM_META, PRICING_LABELS } from "@/lib/apps";
import {
  createDeveloperApp,
  generateDraftAppId,
  IMAGE_FILE_ACCEPT,
  updateDeveloperApp,
  uploadAppImageAsset,
  validateImageFile,
} from "@/lib/developer";
import type { ParsedPwaMetadata } from "@/lib/pwa-parser";
import {
  APP_CATEGORIES,
  APP_PLATFORM_KEYS,
  APP_PRICING_OPTIONS,
  appSubmissionSchema,
  type AppCategory,
  type AppPlatformKey,
  type AppPlatforms,
  type AppPricing,
  type AppRecord,
  type AppSubmissionInput,
} from "@/types";

interface PlatformDraft {
  enabled: boolean;
  url: string;
  label: string;
  minVersion: string;
  manifestUrl: string;
  offlineCapable: boolean;
  installNotes: string;
}

type PlatformDraftMap = Record<AppPlatformKey, PlatformDraft>;

function createEmptyPlatformDraft(): PlatformDraft {
  return {
    enabled: false,
    url: "",
    label: "",
    minVersion: "",
    manifestUrl: "",
    offlineCapable: false,
    installNotes: "",
  };
}

function buildInitialPlatforms(existing?: AppPlatforms): PlatformDraftMap {
  const result = {} as PlatformDraftMap;
  for (const key of APP_PLATFORM_KEYS) {
    const entry = existing?.[key];
    if (entry) {
      const pwaEntry = key === "pwa" ? existing?.pwa : undefined;
      result[key] = {
        enabled: true,
        url: entry.url ?? "",
        label: entry.label ?? "",
        minVersion: entry.minVersion ?? "",
        manifestUrl: pwaEntry?.manifestUrl ?? "",
        offlineCapable: Boolean(pwaEntry?.offlineCapable),
        installNotes: pwaEntry?.installNotes ?? "",
      };
    } else {
      result[key] = createEmptyPlatformDraft();
    }
  }
  // Default to PWA enabled for brand new submissions
  if (!existing) {
    result.pwa.enabled = true;
  }
  return result;
}

function slugifyName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

interface AppFormProps {
  mode: "create" | "edit";
  initialApp?: AppRecord;
  onSuccess: (appId: string, appName: string) => void;
  onCancel?: () => void;
}

export function AppForm({
  mode,
  initialApp,
  onSuccess,
  onCancel,
}: AppFormProps) {
  const { user, getIdToken } = useAuth();
  const [draftAppId] = useState<string>(
    () => initialApp?.id ?? generateDraftAppId(),
  );

  // PWA Auto-Fill state
  const [autoFillUrl, setAutoFillUrl] = useState(
    initialApp?.platforms.pwa?.url ?? "",
  );
  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillError, setAutoFillError] = useState<string | null>(null);
  const [autoFillWarnings, setAutoFillWarnings] = useState<string[]>([]);
  const [autoFillSuccess, setAutoFillSuccess] = useState<string | null>(null);

  // Core metadata
  const [name, setName] = useState(initialApp?.name ?? "");
  const [slug, setSlug] = useState(initialApp?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initialApp?.slug));
  const [tagline, setTagline] = useState(initialApp?.tagline ?? "");
  const [description, setDescription] = useState(initialApp?.description ?? "");
  const [languages, setLanguages] = useState<string[]>(normalizeLanguages(initialApp?.languages));
  const [languageChoice, setLanguageChoice] = useState("");
  const [languageSearch, setLanguageSearch] = useState("");
  const [category, setCategory] = useState<AppCategory>(
    initialApp?.category ?? "productivity",
  );
  const [pricing, setPricing] = useState<AppPricing>(
    normalizeAppPricing(initialApp?.pricing),
  );
  const [themeColor, setThemeColor] = useState(initialApp?.themeColor ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(initialApp?.websiteUrl ?? "");

  // Media
  const [iconUrl, setIconUrl] = useState(initialApp?.iconUrl ?? "");
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [screenshots, setScreenshots] = useState<string[]>(
    initialApp?.screenshots ?? [],
  );
  const [newScreenshotUrl, setNewScreenshotUrl] = useState("");
  const [uploadingScreenshot, setUploadingScreenshot] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Platforms
  const [platforms, setPlatforms] = useState<PlatformDraftMap>(() =>
    buildInitialPlatforms(initialApp?.platforms),
  );

  // Open Source
  const [isOpenSource, setIsOpenSource] = useState(
    initialApp?.isOpenSource ?? false,
  );
  const [repoUrl, setRepoUrl] = useState(initialApp?.repoUrl ?? "");
  const [license, setLicense] = useState(initialApp?.license ?? "");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);

  const iconFileInputRef = useRef<HTMLInputElement>(null);
  const screenshotFileInputRef = useRef<HTMLInputElement>(null);

  const enabledPlatformCount = useMemo(
    () => APP_PLATFORM_KEYS.filter((key) => platforms[key].enabled).length,
    [platforms],
  );

  function handleNameChange(nextName: string) {
    setName(nextName);
    if (!slugTouched) {
      setSlug(slugifyName(nextName));
    }
  }

  function updatePlatformField<K extends keyof PlatformDraft>(
    key: AppPlatformKey,
    field: K,
    value: PlatformDraft[K],
  ) {
    setPlatforms((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
  }

  async function handlePwaAutoFill() {
    const trimmed = autoFillUrl.trim();
    if (!trimmed) {
      setAutoFillError("Enter a PWA URL (e.g. https://squoosh.app) to inspect.");
      return;
    }

    setAutoFillError(null);
    setAutoFillWarnings([]);
    setAutoFillSuccess(null);
    setAutoFilling(true);

    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error("Please sign in to use PWA Auto-Fill.");
      }

      const response = await fetch("/api/pwa/parse", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url: trimmed }),
      });

      const payload = (await response.json()) as {
        metadata?: ParsedPwaMetadata;
        error?: string;
      };

      if (!response.ok || !payload.metadata) {
        throw new Error(
          payload.error ?? "Could not extract metadata from this URL.",
        );
      }

      const meta = payload.metadata;
      if (meta.name) {
        setName(meta.name);
      }
      if (meta.suggestedSlug) {
        setSlug(meta.suggestedSlug);
        setSlugTouched(true);
      }
      if (meta.tagline) {
        setTagline(meta.tagline);
      }
      if (meta.description) {
        setDescription(meta.description);
      }
      if (meta.iconUrl) {
        setIconUrl(meta.iconUrl);
      }
      if (meta.screenshots.length > 0) {
        setScreenshots(meta.screenshots.slice(0, 12));
      }
      if (meta.themeColor) {
        setThemeColor(meta.themeColor);
      }
      if (meta.suggestedCategory) {
        setCategory(meta.suggestedCategory);
      }

      setPlatforms((prev) => ({
        ...prev,
        pwa: {
          ...prev.pwa,
          enabled: true,
          url: meta.canonicalUrl,
          manifestUrl: meta.manifestUrl ?? prev.pwa.manifestUrl,
          offlineCapable: meta.offlineCapable,
        },
      }));

      setAutoFillWarnings(meta.warnings);
      setAutoFillSuccess(
        meta.manifestUrl
          ? "Auto-filled from Web App Manifest and HTML metadata. Review and adjust any field below."
          : "Auto-filled from Open Graph and HTML metadata. Review and adjust any field below.",
      );
    } catch (err) {
      setAutoFillError(
        err instanceof Error
          ? err.message
          : "Failed to parse metadata from the provided URL.",
      );
    } finally {
      setAutoFilling(false);
    }
  }

  async function handleIconUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user) {
      return;
    }

    setMediaError(null);
    const validation = validateImageFile(file);
    if (!validation.valid) {
      setMediaError(validation.error);
      return;
    }

    setUploadingIcon(true);
    try {
      const downloadUrl = await uploadAppImageAsset({
        ownerId: user.uid,
        appId: draftAppId,
        file,
        kind: "icon",
      });
      setIconUrl(downloadUrl);
    } catch (err) {
      setMediaError(
        err instanceof Error ? err.message : "Could not upload app icon.",
      );
    } finally {
      setUploadingIcon(false);
    }
  }

  async function handleScreenshotUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0 || !user) {
      return;
    }

    setMediaError(null);
    const remainingSlots = 12 - screenshots.length;
    if (remainingSlots <= 0) {
      setMediaError("You can attach up to 12 screenshots per app.");
      return;
    }

    const toUpload = files.slice(0, remainingSlots);
    for (const file of toUpload) {
      const validation = validateImageFile(file);
      if (!validation.valid) {
        setMediaError(`${file.name}: ${validation.error}`);
        return;
      }
    }

    setUploadingScreenshot(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of toUpload) {
        const downloadUrl = await uploadAppImageAsset({
          ownerId: user.uid,
          appId: draftAppId,
          file,
          kind: "screenshot",
        });
        uploadedUrls.push(downloadUrl);
      }
      setScreenshots((prev) => [...prev, ...uploadedUrls].slice(0, 12));
    } catch (err) {
      setMediaError(
        err instanceof Error ? err.message : "Could not upload screenshot.",
      );
    } finally {
      setUploadingScreenshot(false);
    }
  }

  function handleAddScreenshotUrl() {
    setMediaError(null);
    const trimmed = newScreenshotUrl.trim();
    if (!trimmed) {
      return;
    }
    if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
      setMediaError("Screenshot URL must start with https:// or http://.");
      return;
    }
    if (screenshots.length >= 12) {
      setMediaError("Maximum of 12 screenshots reached.");
      return;
    }
    if (screenshots.includes(trimmed)) {
      setNewScreenshotUrl("");
      return;
    }
    setScreenshots((prev) => [...prev, trimmed]);
    setNewScreenshotUrl("");
  }

  function handleRemoveScreenshot(index: number) {
    setScreenshots((prev) => prev.filter((_, idx) => idx !== index));
  }

  function buildSubmissionPayload(): AppSubmissionInput {
    const builtPlatforms: AppPlatforms = {};
    for (const key of APP_PLATFORM_KEYS) {
      const draft = platforms[key];
      if (!draft.enabled || !draft.url.trim()) {
        continue;
      }
      const base = {
        url: draft.url.trim(),
        ...(draft.label.trim() ? { label: draft.label.trim() } : {}),
        ...(draft.minVersion.trim()
          ? { minVersion: draft.minVersion.trim() }
          : {}),
      };

      if (key === "pwa") {
        builtPlatforms.pwa = {
          ...base,
          ...(draft.manifestUrl.trim()
            ? { manifestUrl: draft.manifestUrl.trim() }
            : {}),
          ...(draft.offlineCapable ? { offlineCapable: true } : {}),
          ...(draft.installNotes.trim()
            ? { installNotes: draft.installNotes.trim() }
            : {}),
        };
      } else {
        builtPlatforms[key] = base;
      }
    }

    return {
      slug: slug.trim().toLowerCase(),
      name: name.trim(),
      tagline: tagline.trim(),
      description: description.trim(),
      iconUrl: iconUrl.trim(),
      screenshots: screenshots.map((url) => url.trim()).filter(Boolean),
      platforms: builtPlatforms,
      websiteUrl: websiteUrl.trim() ? websiteUrl.trim() : null,
      category,
      pricing,
      languages,
      isOpenSource,
      repoUrl: isOpenSource && repoUrl.trim() ? repoUrl.trim() : null,
      license: isOpenSource && license.trim() ? license.trim() : null,
      themeColor: themeColor.trim() ? themeColor.trim().toLowerCase() : null,
      importedFrom: initialApp?.importedFrom ?? null,
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      return;
    }

    setFormErrors([]);
    const candidate = buildSubmissionPayload();
    const validation = appSubmissionSchema.safeParse(candidate);

    if (!validation.success) {
      const messages = validation.error.issues.map((issue) => {
        const pathLabel =
          issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
        return `${pathLabel}${issue.message}`;
      });
      setFormErrors(messages);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "edit" && initialApp) {
        await updateDeveloperApp(initialApp.id, validation.data);
        onSuccess(initialApp.id, validation.data.name);
      } else {
        const createdId = await createDeveloperApp(
          user.uid,
          validation.data,
          draftAppId,
        );
        onSuccess(createdId, validation.data.name);
      }
    } catch (err) {
      setFormErrors([
        err instanceof Error
          ? err.message
          : "Could not save app. Please check your fields and try again.",
      ]);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* PWA Auto-Fill Bar */}
      <section className="gallery-card space-y-4 rounded-3xl p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-ink" aria-hidden="true" />
            <h2 className="font-serif text-xl font-normal text-ink">
              PWA URL Auto-Fill
            </h2>
          </div>
          <span className="text-sm text-ink-muted">
            manifest.json and Open Graph
          </span>
        </div>

        <p className="text-sm text-ink-secondary">
          Paste a live Progressive Web App URL to automatically extract its
          name, description, icon, screenshots, theme color, and manifest link.
        </p>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Globe
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="url"
              value={autoFillUrl}
              onChange={(event) => setAutoFillUrl(event.target.value)}
              placeholder="https://excalidraw.com"
              aria-label="PWA URL for auto-fill"
              className="h-11 w-full rounded-full border border-hairline-strong bg-canvas pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handlePwaAutoFill}
            disabled={autoFilling}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {autoFilling ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{autoFilling ? "Inspecting..." : "Auto-Fill Metadata"}</span>
          </button>
        </div>

        {autoFillError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{autoFillError}</span>
          </div>
        )}

        {autoFillSuccess && (
          <div className="flex items-start gap-2 rounded-2xl border border-oss-fg/25 bg-oss-bg px-4 py-3 text-sm text-oss-fg">
            <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{autoFillSuccess}</span>
          </div>
        )}

        {autoFillWarnings.length > 0 && (
          <ul className="space-y-1 rounded-2xl border border-hairline bg-subtle/60 px-4 py-3 text-xs text-ink-secondary">
            {autoFillWarnings.map((warning, index) => (
              <li key={index}>• {warning}</li>
            ))}
          </ul>
        )}
      </section>

      {/* Main App Form */}
      <form onSubmit={handleSubmit} className="space-y-8" noValidate>
        {formErrors.length > 0 && (
          <div
            role="alert"
            className="space-y-1.5 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
          >
            <p className="font-medium">Please fix the following before saving:</p>
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {formErrors.map((err, index) => (
                <li key={index}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Section 1: Core Identity */}
        <section className="gallery-card space-y-5 rounded-3xl p-6 sm:p-7">
          <div className="border-b border-hairline pb-3">
            <h2 className="font-serif text-xl font-normal text-ink">
              App Identity
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Essential details shown across Discover cards and the app detail
              page.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">
                App Name <span className="text-red-500">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(event) => handleNameChange(event.target.value)}
                placeholder="Atelier Notes"
                className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">
                URL Slug <span className="text-red-500">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={80}
                value={slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(event.target.value);
                }}
                placeholder="atelier-notes"
                className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
              />
              <span className="block text-sm text-ink-muted">
                Lowercase kebab-case. Storefront URL: /apps/{slug || "your-slug"}
              </span>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Tagline <span className="text-red-500">*</span>
            </span>
            <input
              type="text"
              required
              maxLength={160}
              value={tagline}
              onChange={(event) => setTagline(event.target.value)}
              placeholder="Offline-first markdown notebook for calm, focused writing"
              className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
            />
            <span className="block text-right text-sm text-ink-muted tabular-nums">
              {tagline.length} / 160
            </span>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Description <span className="text-red-500">*</span>
            </span>
            <textarea
              required
              rows={5}
              maxLength={8000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe what makes your app special, key features, privacy approach, and platform highlights."
              className="w-full rounded-2xl border border-hairline-strong bg-canvas p-3.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
            />
          </label>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-ink" htmlFor="app-language">Supported languages</label>
            <input id="app-language" value={languageSearch} onChange={(event) => setLanguageSearch(event.target.value)} placeholder="Search by name or code" className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink" />
            <label className="sr-only" htmlFor="app-language-choice">Add a supported language</label>
            <select id="app-language-choice" disabled={languages.length >= MAX_APP_LANGUAGES} aria-describedby="app-language-limit" value={languageChoice} onChange={(event) => { const code = event.target.value; if (code) setLanguages((current) => addLanguage(current, code)); setLanguageChoice(""); }} className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink">
              <option value="">Add a language</option>
              {LANGUAGES.filter(({ code, name }) => !languages.includes(code) && (name.toLowerCase().includes(languageSearch.toLowerCase()) || code.includes(languageSearch.toLowerCase()))).slice(0, 100).map(({ code, name }) => <option key={code} value={code}>{name} ({code})</option>)}
            </select>
            <p id="app-language-limit" role="status" className="text-sm text-ink-muted">{languages.length >= MAX_APP_LANGUAGES ? `Maximum of ${MAX_APP_LANGUAGES} languages selected. Remove one to add another.` : `${languages.length} of ${MAX_APP_LANGUAGES} languages selected. Search to narrow the list.`}</p>
            <p className="text-sm text-ink-muted">{languages.length ? "Selected languages:" : "Unknown — add the languages your app supports."}</p>
            <div className="flex flex-wrap gap-2">{languages.map((code) => <button type="button" key={code} onClick={() => setLanguages(languages.filter((item) => item !== code))} className="rounded-full border border-hairline-strong px-3 py-1 text-sm" aria-label={`Remove ${languageName(code)}`}>{languageName(code)} ×</button>)}</div>
          </div>

          <div className="grid gap-5 sm:grid-cols-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">Category</span>
              <select
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value as AppCategory)
                }
                className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
              >
                {APP_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">Pricing</span>
              <select
                value={pricing}
                onChange={(event) =>
                  setPricing(event.target.value as AppPricing)
                }
                className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
              >
                {APP_PRICING_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {PRICING_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">
                Theme Color (optional)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick theme color"
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(themeColor)
                      ? themeColor
                      : "#141413"
                  }
                  onChange={(event) => setThemeColor(event.target.value)}
                  className="h-11 w-12 cursor-pointer rounded-xl border border-hairline-strong bg-canvas p-1"
                />
                <input
                  type="text"
                  value={themeColor}
                  onChange={(event) => setThemeColor(event.target.value)}
                  placeholder="#141413"
                  className="h-11 flex-1 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                />
              </div>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Website / Homepage URL (optional)
            </span>
            <input
              type="url"
              maxLength={2048}
              value={websiteUrl}
              onChange={(event) => setWebsiteUrl(event.target.value)}
              placeholder="https://example.com"
              className="h-11 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
            />
            <span className="block text-xs text-ink-muted">
              Optional landing page or official homepage for your app (separate
              from runnable PWA or Web platform links below).
            </span>
          </label>
        </section>

        {/* Section 2: Icon & Screenshots */}
        <section className="gallery-card space-y-6 rounded-3xl p-6 sm:p-7">
          <div className="border-b border-hairline pb-3">
            <h2 className="font-serif text-xl font-normal text-ink">
              Icon &amp; Screenshots
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Paste image URLs or upload PNG, JPEG, WebP, GIF, or AVIF files (up
              to 5 MB each) to Firebase Storage.
            </p>
          </div>

          {mediaError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{mediaError}</span>
            </div>
          )}

          {/* Icon */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <AppIcon
              name={name || "App"}
              iconUrl={iconUrl}
              themeColor={themeColor || null}
              size="lg"
            />
            <div className="flex-1 space-y-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink">
                  App Icon URL <span className="text-red-500">*</span>
                </span>
                <input
                  type="url"
                  required
                  value={iconUrl}
                  onChange={(event) => setIconUrl(event.target.value)}
                  placeholder="https://example.com/icon-512.png"
                  className="h-10 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={iconFileInputRef}
                  type="file"
                  accept={IMAGE_FILE_ACCEPT}
                  onChange={handleIconUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => iconFileInputRef.current?.click()}
                  disabled={uploadingIcon}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline-strong bg-surface px-4 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60"
                >
                  {uploadingIcon ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{uploadingIcon ? "Uploading..." : "Upload Icon"}</span>
                </button>
                <span className="text-sm text-ink-muted">
                  Recommended: square 512×512 PNG or WebP
                </span>
              </div>
            </div>
          </div>

          {/* Screenshots */}
          <div className="space-y-3 border-t border-hairline pt-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink">
                Screenshots ({screenshots.length} / 12)
              </span>
              <div>
                <input
                  ref={screenshotFileInputRef}
                  type="file"
                  accept={IMAGE_FILE_ACCEPT}
                  multiple
                  onChange={handleScreenshotUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => screenshotFileInputRef.current?.click()}
                  disabled={uploadingScreenshot || screenshots.length >= 12}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline-strong bg-surface px-4 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60"
                >
                  {uploadingScreenshot ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {uploadingScreenshot ? "Uploading..." : "Upload Screenshots"}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={newScreenshotUrl}
                onChange={(event) => setNewScreenshotUrl(event.target.value)}
                placeholder="https://example.com/screenshot-1.png"
                aria-label="Add screenshot URL"
                className="h-10 flex-1 rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddScreenshotUrl}
                disabled={screenshots.length >= 12}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-hairline-strong bg-surface px-4 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add URL</span>
              </button>
            </div>

            {screenshots.length > 0 && (
              <div className="grid gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                {screenshots.map((src, index) => (
                  <div
                    key={`${src}-${index}`}
                    className="group relative overflow-hidden rounded-2xl border border-hairline bg-subtle"
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={src}
                        alt={`Screenshot ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveScreenshot(index)}
                      aria-label={`Remove screenshot ${index + 1}`}
                      className="absolute top-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white transition-colors hover:bg-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Section 3: Platforms */}
        <section className="gallery-card space-y-5 rounded-3xl p-6 sm:p-7">
          <div className="border-b border-hairline pb-3">
            <h2 className="font-serif text-xl font-normal text-ink">
              Platform Links <span className="text-red-500">*</span>
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Select at least one platform ({enabledPlatformCount} enabled).
              Open App Store links directly to your web app, store listing, or
              official download page.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {APP_PLATFORM_KEYS.map((key) => {
              const active = platforms[key].enabled;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => updatePlatformField(key, "enabled", !active)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-ink bg-accent text-accent-foreground"
                      : "border-hairline-strong bg-canvas text-ink-secondary hover:text-ink"
                  }`}
                >
                  <span>{PLATFORM_META[key].shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-4">
            {APP_PLATFORM_KEYS.filter((key) => platforms[key].enabled).map(
              (key) => {
                const draft = platforms[key];
                const meta = PLATFORM_META[key];
                return (
                  <div
                    key={key}
                    className="space-y-3 rounded-2xl border border-hairline bg-canvas/60 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-ink">
                        {meta.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updatePlatformField(key, "enabled", false)
                        }
                        className="text-xs text-ink-muted hover:text-ink"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block space-y-1 sm:col-span-2">
                        <span className="text-xs text-ink-secondary">
                          {meta.shortLabel} URL{" "}
                          <span className="text-red-500">*</span>
                        </span>
                        <input
                          type="url"
                          required
                          value={draft.url}
                          onChange={(event) =>
                            updatePlatformField(key, "url", event.target.value)
                          }
                          placeholder={
                            key === "pwa" || key === "web"
                              ? "https://app.example.com"
                              : `https://example.com/${key}`
                          }
                          className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                        />
                        {key === "web" && (
                          <span className="block text-xs text-ink-muted">
                            Use for runnable browser web apps, not marketing
                            landing pages — add your homepage in Website /
                            Homepage URL above.
                          </span>
                        )}
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs text-ink-secondary">
                          Button Label (optional)
                        </span>
                        <input
                          type="text"
                          maxLength={60}
                          value={draft.label}
                          onChange={(event) =>
                            updatePlatformField(
                              key,
                              "label",
                              event.target.value,
                            )
                          }
                          placeholder={meta.defaultActionLabel}
                          className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs text-ink-secondary">
                          Min OS Version (optional)
                        </span>
                        <input
                          type="text"
                          maxLength={40}
                          value={draft.minVersion}
                          onChange={(event) =>
                            updatePlatformField(
                              key,
                              "minVersion",
                              event.target.value,
                            )
                          }
                          placeholder="e.g. macOS 13+"
                          className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                        />
                      </label>
                    </div>

                    {key === "pwa" && (
                      <div className="grid gap-3 border-t border-hairline pt-3 sm:grid-cols-2">
                        <label className="block space-y-1 sm:col-span-2">
                          <span className="text-xs text-ink-secondary">
                            Web App Manifest URL (optional)
                          </span>
                          <input
                            type="url"
                            value={draft.manifestUrl}
                            onChange={(event) =>
                              updatePlatformField(
                                "pwa",
                                "manifestUrl",
                                event.target.value,
                              )
                            }
                            placeholder="https://app.example.com/manifest.webmanifest"
                            className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                          />
                        </label>

                        <label className="flex items-center gap-2.5 text-xs text-ink sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={draft.offlineCapable}
                            onChange={(event) =>
                              updatePlatformField(
                                "pwa",
                                "offlineCapable",
                                event.target.checked,
                              )
                            }
                            className="h-4 w-4 rounded border-hairline-strong accent-ink"
                          />
                          <span>Works offline (Service Worker / local cache)</span>
                        </label>

                        <label className="block space-y-1 sm:col-span-2">
                          <span className="text-xs text-ink-secondary">
                            PWA Install Notes (optional)
                          </span>
                          <input
                            type="text"
                            maxLength={500}
                            value={draft.installNotes}
                            onChange={(event) =>
                              updatePlatformField(
                                "pwa",
                                "installNotes",
                                event.target.value,
                              )
                            }
                            placeholder="Optional tip shown inside the PWA install guide"
                            className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              },
            )}
          </div>
        </section>

        {/* Section 4: Open Source */}
        <section className="gallery-card space-y-4 rounded-3xl p-6 sm:p-7">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Code2 className="h-4 w-4 text-ink" aria-hidden="true" />
              <div>
                <h2 className="font-serif text-xl font-normal text-ink">
                  Open Source
                </h2>
                <p className="text-xs text-ink-muted">
                  Enable to display the Open Source badge and link directly to
                  your repository.
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={isOpenSource}
                onChange={(event) => setIsOpenSource(event.target.checked)}
                className="h-4 w-4 rounded border-hairline-strong accent-ink"
              />
              <span>Open Source</span>
            </label>
          </div>

          {isOpenSource && (
            <div className="grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">
                  Source Repository URL <span className="text-red-500">*</span>
                </span>
                <input
                  type="url"
                  required
                  value={repoUrl}
                  onChange={(event) => setRepoUrl(event.target.value)}
                  placeholder="https://github.com/org/project"
                  className="h-10 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">
                  License (optional)
                </span>
                <input
                  type="text"
                  maxLength={60}
                  value={license}
                  onChange={(event) => setLicense(event.target.value)}
                  placeholder="MIT, Apache-2.0, GPL-3.0"
                  className="h-10 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                />
              </label>
            </div>
          )}
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-6">
          <p className="text-xs text-ink-muted">
            {mode === "create"
              ? "New apps enter the moderation queue as pending until approved by an editor."
              : "Saving updates your app listing. Moderation status and featured placement are managed by admins."}
          </p>

          <div className="flex items-center gap-3">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                disabled={submitting}
                className="inline-flex h-11 items-center rounded-full border border-hairline-strong px-5 text-sm font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting || uploadingIcon || uploadingScreenshot}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? mode === "create"
                    ? "Submitting..."
                    : "Saving..."
                  : mode === "create"
                    ? "Submit for Review"
                    : "Save Changes"}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
