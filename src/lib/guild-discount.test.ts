import { describe, expect, it } from 'vitest';
import { guildBenefitLabel, guildDiscountFor } from './guild-discount';

const member = (tier: any, extra: Record<string, unknown> = {}) => ({ tier, active: true, ...extra });
const withDiscount = (tier: any, percent: number, max_inr: number | null = null, label?: string) =>
  member(tier, { replay_discount: { percent, max_inr }, ...(label ? { label } : {}) });

describe('guildDiscountFor', () => {
  const at = (guild: any, ticketPrice = 1400) => guildDiscountFor({ ticketPrice, guild, adventurerCap: 1000 });

  it('is zero for anyone who is not an active member', () => {
    expect(at(null)).toBe(0);
    expect(at(undefined)).toBe(0);
    expect(at({ tier: null, active: false })).toBe(0);
    expect(at({ tier: 'guildmaster', active: false })).toBe(0);
  });

  it("keeps an older BGC worker's tier table exactly as before", () => {
    expect(at(member('initiate'), 800)).toBe(160);
    expect(at(member('adventurer'))).toBe(1000);
    expect(at(member('adventurer'), 800)).toBe(800);
    expect(at(member('guildmaster'))).toBe(1400);
    expect(at(member('pathfinder'))).toBe(0);
  });

  it("applies the replay_discount BGC sends, matching the Worker's calculateDiscount", () => {
    expect(at(withDiscount('adventurer', 25))).toBe(350);
    expect(at(withDiscount('pathfinder', 50))).toBe(700);
    expect(at(withDiscount('guildmaster', 100))).toBe(1400);
    expect(at(withDiscount('initiate', 0))).toBe(0);
    expect(at(withDiscount('adventurer', 100, 1000))).toBe(1000);
    expect(at(withDiscount('adventurer', 25), 999)).toBe(250);
  });
});

describe('guildBenefitLabel', () => {
  it('is null for non-members and for a plan worth nothing here', () => {
    expect(guildBenefitLabel(null)).toBeNull();
    expect(guildBenefitLabel({ tier: null, active: false })).toBeNull();
    expect(guildBenefitLabel(withDiscount('initiate', 0, null, 'Initiate'))).toBeNull();
  });

  it("keeps today's wording when BGC sends no number", () => {
    expect(guildBenefitLabel(member('guildmaster'))).toBe('Guildmaster (first ticket free)');
    expect(guildBenefitLabel(member('adventurer'))).toBe('Adventurer (first ticket 100% off, ₹1,000 max discount)');
    expect(guildBenefitLabel(member('initiate'))).toBe('Initiate (20% off the first ticket)');
  });

  it("builds the wording from BGC's numbers and the plan's name", () => {
    expect(guildBenefitLabel(withDiscount('pathfinder', 50, null, 'Pathfinder'))).toBe('Pathfinder (50% off the first ticket)');
    expect(guildBenefitLabel(withDiscount('adventurer', 25, null, 'Adventurer'))).toBe('Adventurer (25% off the first ticket)');
    expect(guildBenefitLabel(withDiscount('guildmaster', 100, null, 'Guildmaster'))).toBe('Guildmaster (first ticket free)');
    expect(guildBenefitLabel(withDiscount('adventurer', 100, 1000, 'Adventurer'))).toBe('Adventurer (first ticket 100% off, ₹1,000 max discount)');
    expect(guildBenefitLabel(withDiscount('initiate', 20, null, 'Community host perk'))).toBe('Community host perk (20% off the first ticket)');
    expect(guildBenefitLabel(withDiscount('pathfinder', 50, 600))).toBe('Pathfinder (50% off the first ticket, ₹600 max discount)');
  });
});
