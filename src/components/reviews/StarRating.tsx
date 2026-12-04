"use client";

import { useState } from "react";
import { Star } from "lucide-react";

interface StarRatingDisplayProps {
  rating: number;
  size?: "sm" | "md";
}

export function StarRatingDisplay({
  rating,
  size = "sm",
}: StarRatingDisplayProps) {
  const rounded = Math.round(rating);
  const iconClass = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";

  return (
    <span
      role="img"
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          aria-hidden="true"
          className={`${iconClass} ${
            value <= rounded
              ? "fill-current text-ink"
              : "text-hairline-strong"
          }`}
        />
      ))}
    </span>
  );
}

interface StarRatingInputProps {
  value: number;
  onChange: (rating: number) => void;
  disabled?: boolean;
}

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Great",
  5: "Exceptional",
};

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
}: StarRatingInputProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const activeValue = hovered ?? value;

  return (
    <div className="flex items-center gap-3">
      <div
        role="radiogroup"
        aria-label="Star rating"
        className="inline-flex items-center gap-1"
        onMouseLeave={() => setHovered(null)}
      >
        {[1, 2, 3, 4, 5].map((starValue) => {
          const filled = starValue <= activeValue;
          return (
            <button
              key={starValue}
              type="button"
              role="radio"
              aria-checked={value === starValue}
              aria-label={`${starValue} ${starValue === 1 ? "star" : "stars"}: ${RATING_LABELS[starValue]}`}
              disabled={disabled}
              onMouseEnter={() => setHovered(starValue)}
              onClick={() => onChange(starValue)}
              className="rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Star
                aria-hidden="true"
                className={`h-5 w-5 transition-colors ${
                  filled
                    ? "fill-current text-ink"
                    : "text-hairline-strong hover:text-ink-muted"
                }`}
              />
            </button>
          );
        })}
      </div>
      {activeValue > 0 && (
        <span className="text-sm text-ink-secondary tabular-nums">
          {activeValue}/5 · {RATING_LABELS[activeValue]}
        </span>
      )}
    </div>
  );
}
