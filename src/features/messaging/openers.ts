/**
 * "Cozy openers": conversation starters built from the other person's own profile — their prompt
 * answers, interests and cuddle style — so the first message is about them, not "hey".
 * Deterministic (same profile → same openers) and pure, so it renders on the server and is tested.
 */

type OpenerSource = {
  display_name: string | null;
  prompts: { question: string; answer: string }[];
  interests: string[];
  affection: {
    cuddle_style: string | null;
    pace: string | null;
    love_languages: string[];
  } | null;
};

const CUDDLE_STYLE: Record<string, string> = {
  big_spoon: "A big spoon! Best cuddle spot: sofa, hammock or blanket fort?",
  little_spoon: "A little spoon! What's your perfect cozy night in?",
  either: "Big spoon or little spoon: what decides it on the day?",
};

const LOVE_LANGUAGE: Record<string, string> = {
  touch:
    "Physical touch is your love language. What's the best hug you've ever had?",
  time: "Quality time person: what's your ideal slow Sunday?",
  words:
    "Words of affirmation: what's the nicest thing someone's ever told you?",
  acts: "Acts of service: what's a small thing someone did that made your week?",
  gifts: "Gift giver: what's the most thoughtful present you've ever received?",
};

const GENERAL = [
  "What does a perfect cozy evening look like for you?",
  "Tea, coffee or hot chocolate on a rainy day?",
  "What's something small that instantly makes your day better?",
];

function shorten(s: string, max = 60): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function buildOpeners(p: OpenerSource, max = 4): string[] {
  const out: string[] = [];
  for (const pr of p.prompts.slice(0, 2)) {
    if (pr.answer.trim())
      out.push(
        `You said "${shorten(pr.answer)}" for "${shorten(pr.question, 50)}". Tell me more?`,
      );
  }
  if (p.interests.length) {
    const [a, b] = p.interests;
    out.push(
      b
        ? `${a} and ${b}! Which one could you talk about for hours?`
        : `You're into ${a}. How did you get into it?`,
    );
  }
  const style = p.affection?.cuddle_style;
  if (style && CUDDLE_STYLE[style]) out.push(CUDDLE_STYLE[style]);
  const lang = p.affection?.love_languages?.find((l) => LOVE_LANGUAGE[l]);
  if (lang) out.push(LOVE_LANGUAGE[lang]);
  for (const g of GENERAL) out.push(g);
  return [...new Set(out)].slice(0, max);
}
