export const DISABILITIES = [
  "adhd",
  "dyslexia",
  "deaf",
  "hard-of-hearing",
  "blind",
  "low-vision",
  "autism",
  "cognitive",
  "motor",
] as const;

export type Disability = (typeof DISABILITIES)[number];

const DISABILITY_SET = new Set<string>(DISABILITIES);

export function isDisability(value: unknown): value is Disability {
  return typeof value === "string" && DISABILITY_SET.has(value);
}

/**
 * Parse a string[] from Firestore/clients into a Disability[].
 * Drops unknown values (logged) so a corrupted profile doesn't crash the pipeline.
 */
export function parseDisabilities(values: unknown): Disability[] {
  if (!Array.isArray(values)) return [];
  const out: Disability[] = [];
  for (const v of values) {
    if (isDisability(v)) out.push(v);
    else if (typeof v === "string") {
      console.warn(`[disabilities] unknown disability value dropped: "${v}"`);
    }
  }
  return out;
}
