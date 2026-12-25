import { cn } from "@/lib/utils";

/**
 * The bd mark: b and d cuddling face to face. Their bowls are two sleepy faces, noses
 * touching, with a little heart where they meet. Below ~32 px use `faces={false}` so it
 * stays crisp (bd + heart only).
 *
 * Colours follow `currentColor` for the letters; the heart and blush have their own accents.
 */
export function BdMark({
  className,
  title = "Cubdles",
  faces = true,
  heart = "var(--color-clay)",
  blush = "var(--color-amber)",
  decorative = false,
}: {
  className?: string;
  title?: string;
  faces?: boolean;
  heart?: string;
  blush?: string;
  /** True when the mark sits next to visible text that already names it. */
  decorative?: boolean;
}) {
  return (
    <svg
      viewBox="24 4 152 124"
      className={className}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": title })}
    >
      <g fill="none" stroke="currentColor" strokeWidth="19" strokeLinecap="round">
        <path d="M34 14V112" />
        <path d="M166 14V112" />
        <circle cx="64" cy="82" r="29.5" />
        <circle cx="136" cy="82" r="29.5" />
      </g>
      {faces ? (
        <>
          <g fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round">
            <path d="M68 79q6 5 12 0" />
            <path d="M120 79q6 5 12 0" />
          </g>
          <ellipse cx="76" cy="91" rx="5" ry="3" fill={blush} />
          <ellipse cx="124" cy="91" rx="5" ry="3" fill={blush} />
        </>
      ) : null}
      <path
        transform={`translate(100 ${faces ? 34 : 30}) scale(${faces ? 1.3 : 1.8})`}
        d="M0 9C-7 4-10-1-7-5C-5-8-1-7 0-4C1-7 5-8 7-5C10-1 7 4 0 9Z"
        fill={heart}
      />
    </svg>
  );
}

/**
 * The Cubdles wordmark (said "cuddles"): "Cu" + the bd mark + "les". Never "correct" the spelling.
 * Size it with a text-size class; the mark scales with the type.
 */
export function Wordmark({
  className,
  tone = "day",
}: {
  className?: string;
  /** "night" for dark backgrounds: cream letters, amber heart. */
  tone?: "day" | "night";
}) {
  return (
    <span
      className={cn(
        "font-display inline-flex items-baseline text-[1.6rem] font-semibold leading-none",
        tone === "night" ? "text-cream-text" : "text-cocoa",
        className,
      )}
      aria-label="Cubdles"
      role="img"
    >
      <span aria-hidden>Cu</span>
      <BdMark
        decorative
        heart={tone === "night" ? "var(--color-amber)" : undefined}
        className="mx-[0.02em] inline-block h-[0.86em] w-auto self-baseline translate-y-[0.02em]"
      />
      <span aria-hidden>les</span>
    </span>
  );
}

/**
 * The bd mascot: the mark as a character, tucked under a stitched blanket. Used for big moments
 * (home hero, match, empty states). It breathes gently; motion is off for reduced-motion users.
 */
export function BdMascot({
  className,
  eyes = "sleepy",
  blanket = true,
  ink = "currentColor",
  label,
}: {
  className?: string;
  eyes?: "sleepy" | "open";
  blanket?: boolean;
  ink?: string;
  /** Leave out when the mascot is decoration next to text. */
  label?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 150"
      className={className}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <g className="cub-breathe">
        <g fill="none" stroke={ink} strokeWidth="16" strokeLinecap="round">
          <path d="M34 14V112" />
          <path d="M166 14V112" />
          <circle cx="64" cy="82" r="30" />
          <circle cx="136" cy="82" r="30" />
        </g>
        {eyes === "open" ? (
          <>
            <circle cx="76" cy="72" r="4.5" fill={ink} />
            <circle cx="124" cy="72" r="4.5" fill={ink} />
          </>
        ) : (
          <g fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round">
            <path d="M68 76q6 5 12 0" />
            <path d="M120 76q6 5 12 0" />
          </g>
        )}
        <ellipse cx="76" cy="88" rx="5" ry="3" fill="var(--color-amber)" />
        <ellipse cx="124" cy="88" rx="5" ry="3" fill="var(--color-amber)" />
      </g>
      <path
        className="cub-float"
        transform="translate(100 30) scale(1.3)"
        d="M0 9C-7 4-10-1-7-5C-5-8-1-7 0-4C1-7 5-8 7-5C10-1 7 4 0 9Z"
        fill="var(--color-amber)"
      />
      {blanket ? (
        <>
          <path
            d="M2 96C36 84 66 104 100 92C134 80 164 104 198 92V140A10 10 0 0 1 188 150H12A10 10 0 0 1 2 140Z"
            fill="var(--color-clay)"
          />
          <path
            d="M18 124H182"
            stroke="var(--color-amber-soft)"
            strokeWidth="3"
            strokeDasharray="8 7"
            strokeLinecap="round"
          />
        </>
      ) : null}
    </svg>
  );
}
