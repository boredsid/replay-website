// worker/src/bgc-client.ts
import type { Env } from "./index";

export type GuildTier = "initiate" | "adventurer" | "pathfinder" | "guildmaster";

const GUILD_TIERS: readonly GuildTier[] = ["initiate", "adventurer", "pathfinder", "guildmaster"];

/**
 * What a membership is worth at REPLAY, as BGC decides it: a percentage of the
 * first ticket, optionally capped in rupees. BGC owns this number — its admins
 * set it per plan — so REPLAY applies it rather than keeping its own table of
 * what each tier gets.
 */
export interface ReplayDiscount {
  percent: number;
  max_inr: number | null;
}

export interface GuildStatus {
  tier: GuildTier | null;
  active: boolean;
  /** The plan's name as BGC shows it, e.g. "Pathfinder" or "Community host perk". */
  label?: string;
  /**
   * Sent by BGC from Guild Path v2 (Dec 2026). An older BGC worker sends only
   * `{ tier, active }`, which leaves pricing on the tier table in `pricing.ts`.
   */
  replay_discount?: ReplayDiscount;
}

const NO_MEMBERSHIP: GuildStatus = { tier: null, active: false };

function readReplayDiscount(input: unknown): ReplayDiscount | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const { percent, max_inr } = input as Record<string, unknown>;
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100) return undefined;
  if (max_inr === null || max_inr === undefined) return { percent, max_inr: null };
  if (typeof max_inr !== "number" || !Number.isFinite(max_inr) || max_inr < 0) return undefined;
  return { percent, max_inr };
}

/**
 * Keep only the parts of BGC's answer REPLAY understands, in shapes it trusts.
 *
 * This object reaches the database (`guild_tier_at_purchase` has a check
 * constraint) and the public lookup response, so nothing passes through
 * unexamined. A tier REPLAY doesn't know is treated as no membership at all:
 * failing closed costs a member their discount, while passing it through would
 * fail the insert and lose the booking. A malformed `replay_discount` is
 * dropped, leaving that member on the tier table.
 */
export function readGuildStatus(body: unknown): GuildStatus {
  if (!body || typeof body !== "object" || Array.isArray(body)) return NO_MEMBERSHIP;
  const raw = body as Record<string, unknown>;
  if (raw.active !== true) return NO_MEMBERSHIP;
  if (typeof raw.tier !== "string" || !GUILD_TIERS.includes(raw.tier as GuildTier)) return NO_MEMBERSHIP;

  const status: GuildStatus = { tier: raw.tier as GuildTier, active: true };
  if (typeof raw.label === "string" && raw.label.trim() !== "") {
    status.label = raw.label.trim().slice(0, 60);
  }
  const replayDiscount = readReplayDiscount(raw.replay_discount);
  if (replayDiscount) status.replay_discount = replayDiscount;
  return status;
}

export async function fetchGuildStatus(env: Env, phone: string): Promise<GuildStatus> {
  try {
    const res = await fetch(`${env.BGC_WORKER_URL}/api/guild-status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.REPLAY_TO_BGC_SECRET}`,
      },
      body: JSON.stringify({ phone }),
    });
    if (!res.ok) return NO_MEMBERSHIP;
    return readGuildStatus(await res.json());
  } catch {
    return NO_MEMBERSHIP;
  }
}
