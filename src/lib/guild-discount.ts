// src/lib/guild-discount.ts
// Browser mirror of `calculateDiscount` in worker/src/pricing.ts, so the price
// summary re-prices instantly when the attendee changes pass, day or quantity.
// The Worker re-evaluates on submit and is the authority; change one and you
// must change the other. Both have their own tests.
//
// Since Guild Path v2 (Dec 2026) BGC sends what each plan is worth here as
// `replay_discount`, set per plan by BGC's admins. The tier table is what REPLAY
// charged before BGC sent that number, kept for an older BGC worker.
import type { ApiLookupPhoneResponse } from './types';

type Guild = ApiLookupPhoneResponse['guild'];

const inr = (n: number) => '₹' + n.toLocaleString('en-IN');

/** The Guild Path discount on one ticket. Zero for anyone not currently a member. */
export function guildDiscountFor(args: {
  ticketPrice: number;
  guild: Guild | null | undefined;
  adventurerCap: number;
}): number {
  const { ticketPrice, guild, adventurerCap } = args;
  if (!guild?.active || !guild.tier) return 0;
  const replay = guild.replay_discount;
  if (replay) {
    const amount = Math.round((ticketPrice * replay.percent) / 100);
    return Math.min(ticketPrice, amount, replay.max_inr ?? Infinity);
  }
  if (guild.tier === 'initiate') return Math.round(ticketPrice * 0.2);
  if (guild.tier === 'adventurer') return Math.min(ticketPrice, adventurerCap);
  if (guild.tier === 'guildmaster') return ticketPrice;
  return 0;
}

/**
 * The line that tells a member what their plan gets them here, or null when it
 * gets them nothing (not a member, or a plan worth 0% at REPLAY).
 */
export function guildBenefitLabel(guild: Guild | null | undefined): string | null {
  if (!guild?.active || !guild.tier) return null;
  const replay = guild.replay_discount;
  if (!replay) {
    if (guild.tier === 'guildmaster') return 'Guildmaster (first ticket free)';
    if (guild.tier === 'adventurer') return 'Adventurer (first ticket 100% off, ₹1,000 max discount)';
    if (guild.tier === 'initiate') return 'Initiate (20% off the first ticket)';
    return null;
  }
  if (replay.percent <= 0) return null;
  const name = guild.label || guild.tier.charAt(0).toUpperCase() + guild.tier.slice(1);
  const max = replay.max_inr;
  if (replay.percent >= 100) {
    return max === null ? `${name} (first ticket free)` : `${name} (first ticket 100% off, ${inr(max)} max discount)`;
  }
  return `${name} (${replay.percent}% off the first ticket${max === null ? '' : `, ${inr(max)} max discount`})`;
}
