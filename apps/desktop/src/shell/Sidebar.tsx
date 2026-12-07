import { CircleUserRound, ListMusic, Settings } from 'lucide-react';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { invoke } from '@tauri-apps/api/core';
import {
  Sidebar as SidebarPanel,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  ScrollArea,
} from 'glisse';
import { PrefetchNavLink } from '@/components/PrefetchLink';
import { Menu, MenuItem, MenuHeader, MenuSeparator } from '@/components/Menu';
import { useArtworkUrl } from '@/components/music/Artwork';
import {
  AlbumsIcon,
  AllPlaylistsIcon,
  ArtistsIcon,
  HomeIcon,
  RadioWavesIcon,
  RecentlyAddedIcon,
  SearchIcon,
  SongsIcon,
  type NavIconProps,
} from '@/components/icons/NavIcons';
import { useGoogle } from '@/state/google';
import { useT, type MessageKey } from '@/i18n';
import type { PlaylistRow } from '@/types';

interface NavItem {
  to: string;
  label: MessageKey;
  Icon: (props: NavIconProps) => React.ReactNode;
}

// Rows are Music's: 18px glyphs in the accent colour, the open one on a
// rounded fill. The glyphs are the app's own (NavIcons.tsx), as the labels are
// the app's own words.
const PRIMARY: NavItem[] = [
  { to: '/search', label: 'nav.search', Icon: (props) => <SearchIcon size={24} {...props} /> },
  { to: '/home', label: 'nav.home', Icon: (props) => <HomeIcon size={24} {...props} /> },
  { to: '/radio', label: 'nav.radio', Icon: (props) => <RadioWavesIcon size={24} {...props} /> },
];

const LIBRARY: NavItem[] = [
  { to: '/library/recent', label: 'nav.recent', Icon: (props) => <RecentlyAddedIcon size={24} {...props} /> },
  { to: '/library/artists', label: 'nav.artists', Icon: (props) => <ArtistsIcon size={24} {...props} /> },
  { to: '/library/albums', label: 'nav.albums', Icon: (props) => <AlbumsIcon size={24} {...props} /> },
  { to: '/library/songs', label: 'nav.songs', Icon: (props) => <SongsIcon size={24} {...props} /> },
];

function NavRows({ items }: { items: NavItem[] }) {
  const t = useT();
  return (
    <SidebarMenu>
      {items.map(({ to, label, Icon }) => (
        <SidebarMenuItem key={to}>
          <SidebarMenuButton value={to} render={<PrefetchNavLink to={to} />}>
              <Icon />
            <span>{t(label)}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

// Google profiles can have a name but no picture: fall back to initials, or
// the email's first letter when the profile has no name either.
function accountInitials(name: string, email: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return email.trim().slice(0, 1).toUpperCase() || '?';
}

/**
 * The footer's account row: signed out it is the one-click entry to the Google
 * sign-in flow (the browser opens; this window never leaves the sidebar);
 * signed in it shows the profile and a menu with the email and Sign Out.
 */
function ProfileArea() {
  const profile = useGoogle((s) => s.profile);
  const signingIn = useGoogle((s) => s.signingIn);
  const error = useGoogle((s) => s.error);
  const signIn = useGoogle((s) => s.signIn);
  const signOut = useGoogle((s) => s.signOut);
  const switchAccount = useGoogle((s) => s.switchAccount);
  const [menuOpen, setMenuOpen] = useState(false);
  const rowRef = useRef<HTMLButtonElement>(null);
  const picture = useArtworkUrl(profile?.picture.startsWith('https://') ? profile.picture : null);

  if (!profile) {
    return (
      <div>
        <SidebarMenuButton size="lg" onClick={() => void signIn()} disabled={signingIn} aria-disabled={signingIn}>
          <span className="grid size-[26px] flex-none place-items-center rounded-full text-key">
            <CircleUserRound size={22} strokeWidth={1.6} />
          </span>
          <span className="truncate">{signingIn ? 'Signing in…' : 'Continue with Google'}</span>
        </SidebarMenuButton>
        {/* Honest failure feedback (no client ID, cancelled, offline…), never a silent click. */}
        {error && (
          <p className="mt-0.5 truncate px-2 type-footnote text-secondary" title={error}>
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <>
      <SidebarMenuButton
        ref={rowRef}
        size="lg"
        onClick={() => setMenuOpen(true)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        {picture ? (
          <img src={picture} alt="" className="size-[26px] flex-none rounded-full object-cover" />
        ) : (
          <span className="grid size-[26px] flex-none place-items-center rounded-full bg-key type-[600_11px/14px] text-white">
            {accountInitials(profile.name, profile.email)}
          </span>
        )}
        <span className="truncate">{profile.name || profile.email}</span>
      </SidebarMenuButton>
      {menuOpen && rowRef.current && (
        <Menu anchor={rowRef.current} placement="above-start" onClose={() => setMenuOpen(false)} label="Account">
          <MenuHeader>{profile.email}</MenuHeader>
          <MenuSeparator />
          <MenuItem
            onSelect={() => {
              setMenuOpen(false);
              void switchAccount();
            }}
          >
            Switch Account
          </MenuItem>
          <MenuItem
            destructive
            onSelect={() => {
              setMenuOpen(false);
              void signOut();
            }}
          >
            Sign Out
          </MenuItem>
        </Menu>
      )}
    </>
  );
}

/**
 * The left sidebar, as macOS 26 and Music draw one: a column of glass floating
 * beside the page, 30px rows under small headings, the open row on a rounded
 * fill, and the playlists under their own group. The window's traffic lights
 * sit over its header.
 */
export function Sidebar() {
  const t = useT();
  const { pathname } = useLocation();
  const playlists = useQuery({ queryKey: ['local', 'playlists'], queryFn: () => invoke<PlaylistRow[]>('playlists_get') });
  const open = (to: string) => (pathname === to || pathname.startsWith(`${to}/`) ? to : undefined);

  return (
    <SidebarPanel aria-label="Main" value={open(pathname) ?? null} collapsible="offcanvas">
      {/* The title bar is overlaid, so the first row sits below the traffic lights. */}
      <SidebarHeader>
        <div data-tauri-drag-region className="h-[26px]" />
      </SidebarHeader>
      <ScrollArea className="min-h-0 flex-1">
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <NavRows items={PRIMARY} />
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup collapsible defaultOpen>
            <SidebarGroupLabel>{t('nav.librarySection')}</SidebarGroupLabel>
            <SidebarGroupContent>
              <NavRows items={LIBRARY} />
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton value="/settings" render={<PrefetchNavLink to="/settings" />}>
                    <span className="grid size-[18px] place-items-center text-key">
                      <Settings size={20} strokeWidth={1.8} />
                    </span>
                    <span>{t('nav.settings')}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup collapsible defaultOpen>
            <SidebarGroupLabel>{t('nav.playlists')}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton value="/library/playlists" render={<PrefetchNavLink to="/library/playlists" />}>
                    <span className="grid size-[18px] place-items-center text-key">
                      <AllPlaylistsIcon size={22} />
                    </span>
                    <span>{t('nav.allPlaylists')}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                {playlists.data?.map((playlist) => (
                  <SidebarMenuItem key={playlist.id}>
                    <SidebarMenuButton
                      value={`/playlist/${playlist.id}`}
                      render={<PrefetchNavLink to={`/playlist/${playlist.id}`} />}
      >
                      <span className="grid size-[18px] place-items-center text-key">
                    <ListMusic size={20} strokeWidth={1.8} />
                  </span>
                      <span>{playlist.name}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
            ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </ScrollArea>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
          <ProfileArea />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </SidebarPanel>
  );
}
