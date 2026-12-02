/**
 * Profile strength: a transparent checklist (no AI), in the spirit of Bumble's Profile Guidance and
 * Hinge's Prompt Feedback. Each item says why it matters and links straight to the right editor.
 * Pure and unit-tested.
 */
export type StrengthInput = {
  photos: number;
  bio: string | null;
  prompts: { question: string; answer: string }[];
  interests: string[];
  intention: string | null;
  job_title: string | null;
  education: string | null;
  affection: {
    cuddle_style: string | null;
    pace: string | null;
    love_languages: string[];
  } | null;
  verified: boolean;
};

export type StrengthTip = {
  key: string;
  label: string;
  why: string;
  href: string;
  points: number;
};

const GENERIC =
  /^(hi|hey|hello|ask me|just ask|idk|nothing|n\/a|na|-|\.+|lol|.)$/i;

export function profileStrength(p: StrengthInput): {
  score: number;
  tips: StrengthTip[];
} {
  const checks: (StrengthTip & { done: boolean })[] = [
    {
      key: "photos",
      label: p.photos
        ? `Add ${Math.max(0, 4 - p.photos)} more photo${4 - p.photos === 1 ? "" : "s"}`
        : "Add your first photo",
      why: "Profiles with 4 or more photos get far more likes. Include one clear face shot and one doing something you love.",
      href: "/app/me/edit/photos",
      points: 25,
      done: p.photos >= 4,
    },
    {
      key: "verified",
      label: "Get photo-verified",
      why: "The Verified badge shows you're really you, and many people only reply to verified profiles.",
      href: "/app/me#verification",
      points: 15,
      done: p.verified,
    },
    {
      key: "prompts",
      label: p.prompts.length ? "Answer all 3 prompts" : "Answer a prompt",
      why: "Prompts give people something to message you about. Specific answers get more replies than one-liners.",
      href: "/app/me/edit/prompts",
      points: 15,
      done:
        p.prompts.length >= 3 &&
        p.prompts.every(
          (x) => x.answer.trim().length >= 20 && !GENERIC.test(x.answer.trim()),
        ),
    },
    {
      key: "bio",
      label: "Write a short bio",
      why: "Two or three sentences about what a good day looks like for you is plenty.",
      href: "/app/me/edit/about",
      points: 10,
      done: (p.bio ?? "").trim().length >= 40,
    },
    {
      key: "affection",
      label: "Finish your affection profile",
      why: 'Your cuddle style and pace power your matches and Cubdles\' "why you match" reasons.',
      href: "/app/me/edit/affection",
      points: 15,
      done: Boolean(
        p.affection?.cuddle_style &&
        p.affection.pace &&
        p.affection.love_languages.length,
      ),
    },
    {
      key: "interests",
      label: "Add at least 5 interests",
      why: "Shared interests are one of the strongest reasons people match.",
      href: "/app/me/edit/interests",
      points: 10,
      done: p.interests.length >= 5,
    },
    {
      key: "intention",
      label: "Say what you're looking for",
      why: "Being clear about intentions saves everyone time.",
      href: "/app/me/edit/looking-for",
      points: 5,
      done: Boolean(p.intention),
    },
    {
      key: "work",
      label: "Add your work or studies",
      why: "It's an easy conversation starter.",
      href: "/app/me/edit/about",
      points: 5,
      done: Boolean(p.job_title || p.education),
    },
  ];
  const score = checks.reduce((s, c) => s + (c.done ? c.points : 0), 0);
  const tips = checks
    .filter((c) => !c.done)
    .sort((a, b) => b.points - a.points)
    .map((c) => ({
      key: c.key,
      label: c.label,
      why: c.why,
      href: c.href,
      points: c.points,
    }));
  return { score, tips };
}
