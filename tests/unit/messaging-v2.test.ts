import { describe, expect, it } from "vitest";
import { COMFORT_ITEMS, comfortLabel, isComfortKey } from "@/features/messaging/comfort";
import { buildOpeners } from "@/features/messaging/openers";
import { contactAlertText, scanMessage } from "@/features/messaging/safety-scan";

describe("scanMessage", () => {
  it("lets ordinary, affectionate messages through", () => {
    for (const t of ["Hey! How was your day?", "I'd love a long hug after this week", "Want to get chai on Sunday?", "You have a lovely smile"]) {
      expect(scanMessage(t)).toEqual({ harmful: false, contact: [] });
    }
  });
  it("flags insults and unsolicited sexual requests", () => {
    expect(scanMessage("send me nudes").harmful).toBe(true);
    expect(scanMessage("you're ugly").harmful).toBe(true);
    expect(scanMessage("F*** off").harmful).toBe(false); // starred words are left alone
    expect(scanMessage("fuck you").harmful).toBe(true);
    expect(scanMessage("chutiya").harmful).toBe(true);
  });
  it("spots phone numbers, handles and payment details", () => {
    expect(scanMessage("call me on +91 98765 43210").contact).toContain("phone");
    expect(scanMessage("add me on whatsapp").contact).toContain("social");
    expect(scanMessage("my insta is cozy.cat").contact).toContain("social");
    expect(scanMessage("pay at rahul99@okaxis").contact).toContain("payment");
    expect(scanMessage("rahul99@okaxis").contact).not.toContain("email");
    expect(scanMessage("mail me at a@b.com").contact).toContain("email");
  });
  it("spots money requests typical of scams", () => {
    expect(scanMessage("can you send me 5000 rupees for my mum").contact).toContain("money_request");
    expect(scanMessage("I'm stuck at the airport, customs needs fees to be paid").contact).toContain("money_request");
    expect(scanMessage("guaranteed returns on this trading app").contact).toContain("money_request");
    expect(scanMessage("I need to pay my rent this week, ugh").contact).toEqual([]);
  });
  it("explains the risk to the receiver", () => {
    expect(contactAlertText(["money_request"], "Sam")).toMatch(/never send money/i);
    expect(contactAlertText(["phone"], "Sam")).toMatch(/another app/i);
    expect(contactAlertText([], "Sam")).toBeNull();
  });
});

describe("buildOpeners", () => {
  const base = { display_name: "Mira", prompts: [], interests: [], affection: null };
  it("starts from their prompts, interests and cuddle style", () => {
    const o = buildOpeners({
      ...base,
      prompts: [{ question: "My simple pleasures", answer: "Rainy days and filter coffee" }],
      interests: ["Hiking", "Baking"],
      affection: { cuddle_style: "little_spoon", pace: null, love_languages: ["touch"] },
    });
    expect(o[0]).toContain("Rainy days and filter coffee");
    expect(o[1]).toContain("Hiking and Baking");
    expect(o[2]).toMatch(/little spoon/i);
    expect(o).toHaveLength(4);
  });
  it("falls back to cozy general questions", () => {
    expect(buildOpeners(base)).toHaveLength(3);
  });
  it("shortens long answers and never repeats", () => {
    const o = buildOpeners({ ...base, prompts: [{ question: "Q", answer: "a".repeat(200) }] }, 10);
    expect(o[0].length).toBeLessThan(120);
    expect(new Set(o).size).toBe(o.length);
  });
});

describe("comfort items", () => {
  it("has labels for every key", () => {
    for (const i of COMFORT_ITEMS) expect(comfortLabel(i.key)).toBe(i.label);
    expect(isComfortKey("spooning")).toBe(true);
    expect(isComfortKey("nope")).toBe(false);
  });
});
