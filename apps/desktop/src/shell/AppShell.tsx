import { Suspense, lazy, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router';
import { SidebarInset, SidebarProvider } from 'glisse';
import { PlayerBar } from './PlayerBar';
import { Sidebar } from './Sidebar';
import { Toolbar } from './Toolbar';

/**
 * The desktop shell, as the upstream web player composes it: a column of glass
 * floating over a scrolling page, the player pill over the page's foot, the
 * side panel (Up Next / lyrics) over the right edge, and the full-screen player
 * over everything but menus. glisse's SidebarProvider owns the panel's width,
 * its slide, and the phone's drawer.
 */
const SidePanel = lazy(() => import('./SidePanel').then((m) => ({ default: m.SidePanel })));
const FullScreenPlayer = lazy(() => import('./FullScreenPlayer').then((m) => ({ default: m.FullScreenPlayer })));
const MobileTopBar = lazy(() => import('./MobileTopBar').then((m) => ({ default: m.MobileTopBar })));

export function AppShell() {
  const { pathname } = useLocation();
  const pageRef = useRef<HTMLElement>(null);
  // Each page starts at its top. The scroller outlives the route, so without
  // this the next page opens at whatever offset the last one was left at and
  // its first rows sit above the window's edge.
  useEffect(() => {
    const page = pageRef.current;
    if (page) page.scrollTop = 0;
  }, [pathname]);
  return (
    <SidebarProvider className="h-full [--lg-sidebar-width:var(--web-navigation-width)]" breakpoint={484} shortcut={false}>
        <Sidebar />
      {/* The page column keeps clear of the panel through the inset's own
          border, which stays clear so the window's vibrancy shows there. */}
      <SidebarInset className="min-h-0 overflow-hidden bg-page [background-clip:padding-box]">
          <MobileTopBar />
          {/* Music's toolbar: the centred search field and the scope control. */}
          <Toolbar />
          <main
          ref={pageRef}
            id="scrollable-page"
            className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]"
          >
            <div className="min-h-full pb-[calc(var(--player-pill-height)+var(--player-bottom-offset)+40px)]">
              <Outlet />
            </div>
          </main>
        <PlayerBar />
        <SidePanel />
      </SidebarInset>
      <Suspense>
        <FullScreenPlayer />
      </Suspense>
    </SidebarProvider>
  );
}
