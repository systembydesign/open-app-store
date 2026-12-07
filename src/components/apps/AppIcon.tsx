"use client";

import { useState } from "react";

interface AppIconProps {
  name: string;
  iconUrl: string;
  themeColor?: string | null;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES: Record<NonNullable<AppIconProps["size"]>, string> = {
  sm: "h-12 w-12 rounded-xl text-xl",
  md: "h-14 w-14 rounded-2xl text-2xl",
  lg: "h-20 w-20 rounded-[22px] text-4xl",
};

export function AppIcon({
  name,
  iconUrl,
  themeColor,
  size = "md",
}: AppIconProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const showImage = Boolean(iconUrl) && !imageFailed;

  if (showImage) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden border border-hairline-strong bg-subtle ${SIZE_CLASSES[size]}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={iconUrl}
          alt={`${name} icon`}
          onError={() => setImageFailed(true)}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center border border-hairline-strong bg-subtle font-serif font-normal text-ink ${SIZE_CLASSES[size]}`}
      style={
        themeColor
          ? {
              boxShadow: `inset 0 0 0 1px ${themeColor}22`,
            }
          : undefined
      }
    >
      <span>{initial}</span>
    </div>
  );
}
