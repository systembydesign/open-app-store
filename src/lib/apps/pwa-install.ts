export type PwaInstallPlatform = "ios" | "android" | "desktop";

export interface PwaInstallStep {
  title: string;
  description: string;
}

export interface PwaInstallGuideContent {
  platform: PwaInstallPlatform;
  label: string;
  browserLabel: string;
  summary: string;
  steps: PwaInstallStep[];
}

export const PWA_INSTALL_PLATFORMS: readonly PwaInstallPlatform[] = [
  "ios",
  "android",
  "desktop",
] as const;

export const PWA_INSTALL_GUIDES: Record<
  PwaInstallPlatform,
  PwaInstallGuideContent
> = {
  ios: {
    platform: "ios",
    label: "iOS Safari",
    browserLabel: "Safari on iPhone & iPad",
    summary:
      "Install directly from Safari to launch in a standalone full-screen window from your Home Screen.",
    steps: [
      {
        title: "Open in Safari",
        description:
          "Launch the web app using the Open Web App button above in Safari (third-party iOS browsers rely on Safari for Home Screen installs).",
      },
      {
        title: "Tap the Share button",
        description:
          "Tap the square-with-arrow Share icon in Safari's bottom toolbar (or top bar on iPad).",
      },
      {
        title: "Select Add to Home Screen",
        description:
          "Scroll down the share sheet, tap Add to Home Screen, confirm the name, and tap Add.",
      },
    ],
  },
  android: {
    platform: "android",
    label: "Android Chrome",
    browserLabel: "Chrome on Android",
    summary:
      "Chrome installs Progressive Web Apps as lightweight native-feeling packages in your app drawer.",
    steps: [
      {
        title: "Open in Chrome",
        description:
          "Tap Open Web App above to load the Progressive Web App in Google Chrome.",
      },
      {
        title: "Tap the Install prompt or menu",
        description:
          "Tap the Install banner if shown, or open the three-dot menu in the top-right corner.",
      },
      {
        title: "Choose Install app",
        description:
          "Select Install app (or Add to Home screen) and confirm to add the icon to your home screen and app drawer.",
      },
    ],
  },
  desktop: {
    platform: "desktop",
    label: "Desktop (Chrome / Edge)",
    browserLabel: "Chrome, Edge, or Brave on macOS, Windows & Linux",
    summary:
      "Run the app in its own dedicated window with dock, taskbar, and keyboard-shortcut support.",
    steps: [
      {
        title: "Open the web app",
        description:
          "Click Open Web App above in Chrome, Microsoft Edge, or another Chromium-based browser.",
      },
      {
        title: "Click the Install icon in the address bar",
        description:
          "Look for the monitor-with-arrow Install icon on the right side of the URL bar (or open the browser menu → Cast, save, and share → Install).",
      },
      {
        title: "Confirm installation",
        description:
          "Click Install to create a standalone desktop app window you can pin to your Dock, Start Menu, or launcher.",
      },
    ],
  },
};

export function detectPwaInstallPlatform(
  userAgent: string,
  maxTouchPoints = 0,
): PwaInstallPlatform {
  const ua = userAgent || "";

  if (/iPhone|iPad|iPod/i.test(ua)) {
    return "ios";
  }

  // iPadOS 13+ reports Macintosh in the UA string with multi-touch points.
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) {
    return "ios";
  }

  if (/Android/i.test(ua)) {
    return "android";
  }

  return "desktop";
}
