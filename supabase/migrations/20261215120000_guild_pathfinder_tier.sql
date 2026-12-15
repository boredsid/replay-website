-- Guild Path v2 (BGC, 2026-12-15) adds a fourth plan, Pathfinder, between
-- Adventurer and Guildmaster. BGC's /api/guild-status can now answer
-- `tier: 'pathfinder'`, and a registration whose Guild Path benefit won records
-- that tier here, so the check has to accept it before BGC starts selling it.
--
-- Purely additive: every value allowed before is still allowed.
alter table public.registrations
  drop constraint registrations_guild_tier_at_purchase_check;

alter table public.registrations
  add constraint registrations_guild_tier_at_purchase_check
  check (
    guild_tier_at_purchase in ('initiate', 'adventurer', 'pathfinder', 'guildmaster')
    or guild_tier_at_purchase is null
  );
