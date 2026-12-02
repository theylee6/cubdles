import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { profileStrength, type StrengthInput } from "./profile-strength";

/** Profile strength with the next most valuable steps (server component). */
export function ProfileStrengthCard({ input }: { input: StrengthInput }) {
  const { score, tips } = profileStrength(input);
  if (!tips.length)
    return (
      <div className="rounded-2xl bg-sage-soft px-4 py-3 text-sm ring-1 ring-sage/50">
        <p className="font-semibold">Your profile is complete</p>
        <p className="text-mocha">
          Nice work. Keep your photos fresh every few months.
        </p>
      </div>
    );
  return (
    <section
      aria-labelledby="strength"
      className="rounded-2xl bg-cream px-4 py-3 ring-1 ring-oat"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="strength" className="text-base font-semibold">
          Profile strength
        </h2>
        <span className="text-sm font-semibold text-clay">{score}%</span>
      </div>
      <div
        className="my-2 h-2 overflow-hidden rounded-full bg-linen"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-label="Profile strength"
      >
        <div
          className="h-full rounded-full bg-clay"
          style={{ width: `${score}%` }}
        />
      </div>
      <ul className="flex flex-col">
        {tips.slice(0, 3).map((t) => (
          <li key={t.key}>
            <Link
              href={t.href}
              className="-mx-2 flex items-start gap-2 rounded-xl px-2 py-2 hover:bg-linen"
            >
              <span className="flex-1">
                <span className="block text-sm font-medium">{t.label}</span>
                <span className="block text-xs text-mocha">{t.why}</span>
              </span>
              <ChevronRight
                className="mt-0.5 size-4 shrink-0 text-mocha"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
