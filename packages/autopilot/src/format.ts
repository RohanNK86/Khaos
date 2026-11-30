/** Indian-style rupee amount: 180000 → "₹1,80,000". */
export function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

/** "₹1,80,000", "1,80,000", "180000 " → 180000; NaN when it is not a number. */
export function parseAmount(v: string): number {
  const s = v.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  return s === "" ? Number.NaN : Number(s);
}

/** Whole years between a YYYY-MM-DD birth date and `today`; NaN when the date is not valid. */
export function ageOn(dob: string, today: Date): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob.trim());
  if (!m) return Number.NaN;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() + 1 < mo || (today.getUTCMonth() + 1 === mo && today.getUTCDate() < d)) age--;
  return age;
}
