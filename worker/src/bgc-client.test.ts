import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchGuildStatus, readGuildStatus } from "./bgc-client";

const env = {
  BGC_WORKER_URL: "https://api.boardgamecompany.in",
  REPLAY_TO_BGC_SECRET: "test-secret",
} as any;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("fetchGuildStatus", () => {
  it("posts phone with bearer token and returns parsed response", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ tier: "adventurer", active: true }), { status: 200 })
    );

    const result = await fetchGuildStatus(env, "9999999999");

    expect(result).toEqual({ tier: "adventurer", active: true });
    expect(spy).toHaveBeenCalledWith(
      "https://api.boardgamecompany.in/api/guild-status",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-secret",
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({ phone: "9999999999" }),
      })
    );
  });

  it("returns {tier:null, active:false} when bgc responds non-200", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 500 }));
    const result = await fetchGuildStatus(env, "9999999999");
    expect(result).toEqual({ tier: null, active: false });
  });

  it("returns {tier:null, active:false} when bgc answers with something that isn't JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>", { status: 200 }));
    expect(await fetchGuildStatus(env, "9999999999")).toEqual({ tier: null, active: false });
  });

  it("passes through the Guild Path v2 fields", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ tier: "pathfinder", active: true, label: "Pathfinder", replay_discount: { percent: 50, max_inr: null } }),
        { status: 200 },
      ),
    );
    expect(await fetchGuildStatus(env, "9999999999")).toEqual({
      tier: "pathfinder",
      active: true,
      label: "Pathfinder",
      replay_discount: { percent: 50, max_inr: null },
    });
  });
});

describe("readGuildStatus", () => {
  it("treats an unknown tier as no membership, so it never reaches the check constraint", () => {
    expect(readGuildStatus({ tier: "legend", active: true, replay_discount: { percent: 100, max_inr: null } }))
      .toEqual({ tier: null, active: false });
  });

  it("treats anything but active: true as no membership", () => {
    expect(readGuildStatus({ tier: "guildmaster", active: false })).toEqual({ tier: null, active: false });
    expect(readGuildStatus({ tier: "guildmaster", active: "yes" })).toEqual({ tier: null, active: false });
    expect(readGuildStatus(null)).toEqual({ tier: null, active: false });
    expect(readGuildStatus([])).toEqual({ tier: null, active: false });
  });

  it("keeps an older BGC worker's {tier, active} exactly as before", () => {
    expect(readGuildStatus({ tier: "adventurer", active: true })).toEqual({ tier: "adventurer", active: true });
  });

  it("drops a malformed replay_discount, leaving the member on the tier table", () => {
    for (const bad of [{ percent: 150 }, { percent: -5 }, { percent: "50" }, { percent: 50, max_inr: -1 }, { percent: 50, max_inr: "1000" }, 50]) {
      expect(readGuildStatus({ tier: "adventurer", active: true, replay_discount: bad })).toEqual({ tier: "adventurer", active: true });
    }
  });

  it("accepts a rupee cap and a missing max as no cap", () => {
    expect(readGuildStatus({ tier: "adventurer", active: true, replay_discount: { percent: 100, max_inr: 1000 } }).replay_discount)
      .toEqual({ percent: 100, max_inr: 1000 });
    expect(readGuildStatus({ tier: "guildmaster", active: true, replay_discount: { percent: 100 } }).replay_discount)
      .toEqual({ percent: 100, max_inr: null });
  });

  it("drops fields REPLAY doesn't know and trims the label", () => {
    expect(readGuildStatus({ tier: "initiate", active: true, label: "  Community host perk ", plan_id: "x", email: "a@b.c" }))
      .toEqual({ tier: "initiate", active: true, label: "Community host perk" });
    expect(readGuildStatus({ tier: "initiate", active: true, label: "   " })).toEqual({ tier: "initiate", active: true });
  });
});
