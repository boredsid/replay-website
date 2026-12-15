// worker/src/pricing.ts
import type { Day, PassType } from './validation';
import type { GuildTier, ReplayDiscount } from './bgc-client';

export interface Pricing {
  oneshot: number;                 // one price for any single-day pass
  campaign: number | null;         // null for single-day editions (no multi-day pass)
  adventurer_cap: number;          // Infinity when uncapped
}

export function readPricing(input: unknown): Pricing {
  if (!input || typeof input !== 'object') {
    throw new Error('pricing: not an object');
  }
  const p = input as any;
  let oneshot: number;
  if (typeof p.oneshot === 'number') {
    oneshot = p.oneshot;
  } else if (p.oneshot && typeof p.oneshot === 'object' && !Array.isArray(p.oneshot)) {
    // Rolling-deploy compatibility for the old {day1, day2} database shape.
    const legacyPrices = Object.values(p.oneshot);
    if (typeof p.oneshot.day1 !== 'number' || legacyPrices.some((value) => value !== p.oneshot.day1)) {
      throw new Error('pricing: legacy day prices must be identical numbers');
    }
    oneshot = p.oneshot.day1;
  } else {
    throw new Error('pricing: oneshot required as a number');
  }
  // campaign (multi-day pass) is optional — single-day editions store null.
  const campaign = typeof p.campaign === 'number' ? p.campaign : null;
  const cap = typeof p.adventurer_cap === 'number' ? p.adventurer_cap : Infinity;
  return { oneshot, campaign, adventurer_cap: cap };
}

export function calculateBasePrice(pricing: Pricing, passType: PassType, days: Day[]): number {
  if (passType === 'campaign') return pricing.campaign ?? 0;
  // oneshot: exactly one day, validated upstream
  return pricing.oneshot;
}

/**
 * The Guild Path discount on one ticket.
 *
 * When BGC sends `replay_discount` it is authoritative: BGC's admins set it per
 * plan, and it already accounts for which plan the member bought and when. The
 * tier table below is what REPLAY charged before BGC sent that number, kept for
 * an older BGC worker; it has no entry for Pathfinder, which no such worker can
 * report, so an unexpected Pathfinder without a number gets nothing.
 *
 * Mirrored in src/lib/guild-discount.ts so the form can re-price locally.
 */
export function calculateDiscount(args: {
  base: number;
  tier: GuildTier | null;
  adventurer_cap: number;
  replay_discount?: ReplayDiscount;
}): number {
  const { base, tier, adventurer_cap, replay_discount } = args;
  if (tier === null) return 0;
  if (replay_discount) {
    const amount = Math.round((base * replay_discount.percent) / 100);
    return Math.min(base, amount, replay_discount.max_inr ?? Infinity);
  }
  if (tier === 'initiate') return Math.round(base * 0.2);
  if (tier === 'adventurer') return Math.min(base, adventurer_cap);
  if (tier === 'guildmaster') return base;
  return 0;
}
