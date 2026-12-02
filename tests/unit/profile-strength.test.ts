import { describe, expect, it } from "vitest";
import { profileStrength, type StrengthInput } from "@/features/member/profile-strength";

const empty: StrengthInput = { photos: 0, bio: null, prompts: [], interests: [], intention: null, job_title: null, education: null, affection: null, verified: false };
const full: StrengthInput = {
  photos: 5,
  bio: "Weekend baker, weekday engineer. Happiest under a blanket with a good book.",
  prompts: [
    { question: "A", answer: "Rainy days, filter coffee and a long walk" },
    { question: "B", answer: "Anyone who laughs at their own jokes first" },
    { question: "C", answer: "Building the perfect blanket fort, obviously" },
  ],
  interests: ["Baking", "Hiking", "Books", "Films", "Chai"],
  intention: "long_term",
  job_title: "Engineer",
  education: null,
  affection: { cuddle_style: "little_spoon", pace: "steady", love_languages: ["touch"] },
  verified: true,
};

describe("profileStrength", () => {
  it("scores a complete profile 100 with nothing to do", () => {
    expect(profileStrength(full)).toEqual({ score: 100, tips: [] });
  });
  it("puts the most valuable step first", () => {
    const r = profileStrength(empty);
    expect(r.score).toBe(0);
    expect(r.tips[0].key).toBe("photos");
    expect(r.tips[0].label).toBe("Add your first photo");
  });
  it("counts photos still needed and rejects one-word prompt answers", () => {
    const r = profileStrength({ ...full, photos: 2, prompts: [{ question: "A", answer: "hi" }, ...full.prompts.slice(1)] });
    expect(r.tips.map((t) => t.key)).toEqual(["photos", "prompts"]);
    expect(r.tips[0].label).toBe("Add 2 more photos");
  });
});
