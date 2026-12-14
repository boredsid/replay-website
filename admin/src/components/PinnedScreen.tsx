import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * A full-screen page shown in place of the console (loading, offline, not
 * authorized), pinned the same way `Layout` is.
 *
 * As a Home Screen app on iOS 26 the page itself can scroll up under the
 * status bar even with `body { overflow: hidden }`, and iOS blurs whatever
 * sits behind the clock. Pinning to the screen stops the page scrolling, and
 * the safe-area padding keeps the content below the clock and above the home
 * indicator. Anything taller than the screen scrolls inside this element.
 */
export default function PinnedScreen({ className, style, children }: Props) {
  return (
    <div
      className={cn('fixed inset-0 overflow-y-auto bg-background', className)}
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}
