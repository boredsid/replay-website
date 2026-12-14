import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useWhoAmI } from '@/lib/whoami';
import Sidebar from './Sidebar';
import BottomTabBar from './BottomTabBar';
import TopBar from './TopBar';
import MobileMoreMenu from './MobileMoreMenu';
import { OfflineBanner } from './OfflineBanner';

export default function Layout() {
  const [moreOpen, setMoreOpen] = useState(false);
  const who = useWhoAmI();

  // Pinned to the screen so the page itself never scrolls; only <main> does.
  // As a Home Screen app on iOS 26 the page could otherwise slide up under the
  // status bar, taking the top bar with it, and iOS blurs whatever sits behind
  // the clock. No safe-area padding here: `.app-topbar` and `.app-sidebar`
  // already reserve the strip, in the top bar's own background colour.
  return (
    <div className="fixed inset-0 flex bg-background">
      <div className="hidden md:flex">
        <Sidebar />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenMenu={() => setMoreOpen(true)} />
        <OfflineBanner />
        <main className="app-main flex-1 overflow-x-hidden overflow-y-auto bg-muted/30">
          <Outlet />
        </main>
        <BottomTabBar moreOpen={moreOpen} onOpenMore={() => setMoreOpen(true)} />
        <MobileMoreMenu open={moreOpen} onOpenChange={setMoreOpen} email={who?.email} />
      </div>
    </div>
  );
}
