/**
 * The side panel's Radar tab (AUTOPILOT-SPRINT A12): entitlements worked out on this device from the unlocked vault.
 * Pure view model so it can be tested; the details never leave the device.
 */
import type { Tool } from "@mcpify/contracts";
import { conflicts, inr, radar, type Conflict, type RadarItem } from "@mcpify/autopilot";
import type { History } from "./vault.js";

export const ON_DEVICE_NOTE = "Worked out on this device. Your details were not sent anywhere.";

export interface RadarCard {
  toolId: string;
  title: string;
  amount?: string;
  reasons: string[];
  gap?: string;
  window?: string;
  demoData: boolean;
  /** "Fill and review" opens the form prefilled (only for eligible tools we can run). */
  canFill: boolean;
  prefill: Record<string, string>;
}

export interface RadarViewModel {
  note: string;
  total: string;
  totalInr: number;
  nearby: string;
  lanes: { title: "Eligible" | "Almost" | "Not eligible"; cards: RadarCard[] }[];
}

const card = (i: RadarItem): RadarCard => ({
  toolId: i.toolId,
  title: i.title,
  amount: i.benefitInr !== undefined ? `${inr(i.benefitInr)} a year` : undefined,
  reasons: i.reasons,
  gap: i.gap,
  window: i.window ? (i.window.open ? `${i.window.daysLeft} days left to apply` : `Applications ${Date.parse(i.window.opens) > Date.now() ? "open" : "closed"} ${i.window.opens}–${i.window.closes}`) : undefined,
  demoData: i.demoData === true,
  canFill: i.verdict === "eligible" && !i.listingOnly,
  prefill: i.prefill,
});

export function radarViewModel(details: Record<string, string>, tools: Tool[], today = new Date()): RadarViewModel {
  const r = radar(details, tools, today);
  const lane = (title: RadarViewModel["lanes"][number]["title"], take: (i: RadarItem) => boolean) => ({ title, cards: r.items.filter(take).map(card) });
  return {
    note: ON_DEVICE_NOTE,
    total: inr(r.unclaimedInr),
    totalInr: r.unclaimedInr,
    nearby: inr(r.almostInr),
    lanes: [
      lane("Eligible", (i) => i.verdict === "eligible"),
      lane("Almost", (i) => i.verdict === "almost" || i.verdict === "unknown"),
      lane("Not eligible", (i) => i.verdict === "ineligible"),
    ].filter((l) => l.cards.length),
  };
}

/** Conflicts that matter for this form (details it would be filled with). */
export function conflictsFor(history: History, prefilledConcepts: Iterable<string>, today = new Date()): Conflict[] {
  const used = new Set(prefilledConcepts);
  return conflicts(history, today).filter((c) => used.has(c.concept) && c.kind !== "expired");
}
