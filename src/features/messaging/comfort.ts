/** The Comfort check options (keys match private.comfort_items() in the database). */
export const COMFORT_ITEMS = [
  { key: "hug_hello", label: "A hug hello" },
  { key: "hold_hands", label: "Holding hands" },
  { key: "arm_around", label: "An arm around the shoulder" },
  { key: "head_on_shoulder", label: "Head on a shoulder" },
  { key: "cuddle_sofa", label: "Cuddling on the sofa" },
  { key: "spooning", label: "Spooning" },
  { key: "hair_play", label: "Playing with hair" },
  { key: "kiss_cheek", label: "A kiss on the cheek" },
  { key: "kiss", label: "A kiss" },
  { key: "public_affection", label: "Affection in public" },
] as const;

export type ComfortKey = (typeof COMFORT_ITEMS)[number]["key"];

export function comfortLabel(key: string): string {
  return COMFORT_ITEMS.find((i) => i.key === key)?.label ?? key;
}

export function isComfortKey(v: string): v is ComfortKey {
  return COMFORT_ITEMS.some((i) => i.key === v);
}
