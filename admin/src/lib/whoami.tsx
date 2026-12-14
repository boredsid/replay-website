import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchAdmin } from './api';
import PinnedScreen from '@/components/PinnedScreen';

export type Role =
  | 'admin' | 'basic_admin' | 'read_only' | 'check_in' | 'library' | 'programme' | 'event_manager';

interface WhoAmI { email: string; name?: string | null; roles?: Role[]; }
const Ctx = createContext<WhoAmI | null>(null);
export function useWhoAmI() { return useContext(Ctx); }

/**
 * Whether this person holds a role.
 *
 * Used to hide navigation they would only get a 403 from. That is politeness,
 * not enforcement — every route checks for itself, and a hidden link is not a
 * closed door.
 */
export function useHasRole(...roles: Role[]): boolean {
  const who = useContext(Ctx);
  const mine = who?.roles ?? [];
  if (mine.includes('admin')) return true;
  return roles.some((role) => mine.includes(role));
}

/**
 * Whether this person may change a page, as opposed to look at it.
 *
 * Everyone on staff can read the programme, notices and bookings; only the role
 * that owns a page can write to it. Hiding the buttons is politeness — the
 * Worker refuses the request either way — but offering a button that 403s is
 * its own kind of bug.
 */
export function useCanWrite(...owners: Role[]): boolean {
  const who = useContext(Ctx);
  const mine = who?.roles ?? [];
  if (mine.includes('admin') || mine.includes('basic_admin')) return true;
  return owners.some((role) => mine.includes(role));
}

/**
 * Whether this person may change a booking from the events board.
 *
 * Narrower than `useCanWrite` on purpose. The events board is readable by every
 * member of staff and writable by the two admin roles and `event_manager` — a
 * desk role that needs to move somebody uses the session roster, which it
 * already owns. The Worker enforces this; hiding the buttons only keeps us from
 * offering one that 403s.
 *
 * For an event manager it is true of everything on their screen, because the
 * screen only holds sessions that are theirs — the Worker scoped the payload
 * before it arrived, and refuses anything outside it besides.
 */
export function useCanManageEvents(): boolean {
  const mine = useContext(Ctx)?.roles ?? [];
  return mine.includes('admin') || mine.includes('basic_admin') || mine.includes('event_manager');
}

/**
 * Whether this person carries the shared read-only floor.
 *
 * Mirrors `READ_FLOOR_ROLES` in `worker/src/admin/roles.ts`. Every role does
 * except `event_manager`, which is granted named sessions rather than pages —
 * so it is the one role for which the programme, the notices and the ticket
 * list are not there, and links to them should not be drawn.
 */
export function useHasReadFloor(): boolean {
  const mine = useContext(Ctx)?.roles ?? [];
  return hasReadFloor(mine);
}

/** The same question, for code that already holds the roles. */
export function hasReadFloor(roles: readonly string[]): boolean {
  if (roles.includes('admin') || roles.includes('basic_admin')) return true;
  return (['read_only', 'check_in', 'library', 'programme'] as string[]).some((role) => roles.includes(role));
}

/**
 * Whether this person is a full admin, as opposed to a basic one.
 *
 * Narrower than every other check here, and used for exactly one thing: the
 * arrivals list, which is every attendee's phone number in full. Mirrors
 * `ADMIN_ONLY` in `worker/src/admin/roles.ts` — the Worker refuses the request
 * regardless, this only keeps us from drawing a button that 403s.
 */
export function useIsFullAdmin(): boolean {
  return (useContext(Ctx)?.roles ?? []).includes('admin');
}

export function WhoAmIProvider({ fallback, children }: { fallback: ReactNode; children: (who: WhoAmI) => ReactNode }) {
  const [who, setWho] = useState<WhoAmI | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!navigator.onLine) {
        if (active) {
          setOffline(true);
          setLoaded(true);
        }
        return;
      }
      if (active) setLoaded(false);
      try {
        const result = await fetchAdmin<WhoAmI>('/api/admin/whoami');
        if (active) {
          setWho(result);
          setOffline(false);
        }
      } catch {
        if (active) {
          setWho(null);
          setOffline(!navigator.onLine);
        }
      } finally {
        if (active) setLoaded(true);
      }
    };

    void load();
    window.addEventListener('online', load);
    window.addEventListener('offline', load);
    return () => {
      active = false;
      window.removeEventListener('online', load);
      window.removeEventListener('offline', load);
    };
  }, []);
  if (!loaded) return <>{fallback}</>;
  if (!who && offline) {
    return (
      <PinnedScreen className="flex p-6 text-center" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
        <div className="m-auto max-w-sm rounded-xl border bg-background p-6 shadow-sm">
          <img src="/icon-192.png" alt="" className="mx-auto mb-4 h-16 w-16 rounded-2xl" />
          <h1 className="text-xl font-bold">You're offline</h1>
          <p className="mt-2 text-sm text-muted-foreground">Reconnect to verify your admin access and load REPLAY data. The app will continue automatically when you're back online.</p>
        </div>
      </PinnedScreen>
    );
  }
  if (!who) {
    return (
      <PinnedScreen>
        <div className="p-8 text-center">Not authorized. <a className="underline" href="/">Reload</a></div>
      </PinnedScreen>
    );
  }
  return <Ctx.Provider value={who}>{children(who)}</Ctx.Provider>;
}
