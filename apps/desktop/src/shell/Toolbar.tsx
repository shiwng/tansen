import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ChevronRight, ListFilter } from 'lucide-react';
import { AppGlass } from '@/glass/AppGlass';
import { SearchField } from '@/components/music/SearchField';
import { Menu, MenuItem, MenuSeparator } from '@/components/Menu';
import { matchRoute } from '@/pageRegistry';

interface SourceConfig {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
}

/**
 * The page toolbar: a centred search field and the scope control, as Music's
 * window has. The scopes are the real enabled catalogue sources; the local
 * library is its own scope.
 */
export function Toolbar() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Library and Radio pages search themselves in place instead of navigating
  // to /search (Music's "Find in Albums", "Find in Recently Added"): the
  // field sits at the toolbar's right edge above those pages.
  const routePath = matchRoute(location.pathname)?.path ?? '';
  const onPlaylists = routePath === '/library/playlists';
  const inPlaceLabel: Record<string, string> = {
    '/library/albums': 'Find in Albums',
    '/library/recent': 'Find in Recently Added',
    '/radio': 'Find Stations',
  };
  const inPlace = onPlaylists || routePath in inPlaceLabel;
  const query = params.get('q') ?? '';
  const scopeParam = params.get('scope') ?? '';
  const sources = useQuery({
    // Not `['sources']`: Settings caches `sources_get_with_health` under that
    // key, and a shared key would hand it rows without `health`.
    queryKey: ['sources', 'config'],
    queryFn: () => invoke<SourceConfig[]>('sources_get'),
    staleTime: 60_000,
    retry: false,
  });

  const scopes = [
    { value: 'library', label: 'Library' },
    ...(sources.data ?? [])
      .filter((source) => source.enabled && source.kind !== 'local')
      .map((source) => ({ value: source.kind, label: source.name })),
  ];
  const selected = scopes.some((scope) => scope.value === scopeParam) ? scopeParam : '';
  const placeholder = scopes.find((scope) => scope.value === selected)?.label ?? 'Search';

  // The scope control: each segment is as wide as its label (iOS laid out by
  // label), the thumb slides to the open one and, held, follows the pointer.
  // The selection stays owned by the URL; this only mirrors it.
  const scopeTrack = useRef<HTMLDivElement>(null);
  const scopeThumb = useRef<HTMLDivElement>(null);
  const scopeButtons = useRef<Map<string, HTMLButtonElement>>(new Map());
  const drag = useRef<{ id: number; from: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  useLayoutEffect(() => {
    const thumb = scopeThumb.current;
    const button = selected ? scopeButtons.current.get(selected) : undefined;
    if (!thumb) return;
    thumb.style.transition = '';
    thumb.style.opacity = button ? '1' : '0';
    if (!button) return;
    thumb.style.width = `${button.offsetWidth}px`;
    thumb.style.transform = `translateX(${button.offsetLeft}px)`;
  }, [selected, scopes.length, sources.data]);

  // Pressing anywhere on the control drags the thumb; letting go picks the
  // segment it is over. A plain click is still the button's own.
  const onTrackDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || drag.current) return;
    drag.current = { id: e.pointerId, from: e.clientX, moved: false };
    dragged.current = false;
  };
  const onTrackMove = (e: React.PointerEvent) => {
    const held = drag.current;
    const thumb = scopeThumb.current;
    const track = scopeTrack.current;
    if (!held || held.id !== e.pointerId || !thumb || !track) return;
    const values = scopes.map((scope) => scope.value);
    const first = scopeButtons.current.get(values[0]);
    const last = scopeButtons.current.get(values[values.length - 1]);
    if (!first || !last) return;
    if (!held.moved && Math.abs(e.clientX - held.from) < 3) return;
    held.moved = true;
    dragged.current = true;
    track.dataset.dragging = '';
    const width = thumb.offsetWidth;
    const min = first.offsetLeft;
    const max = last.offsetLeft + last.offsetWidth - width;
    const at = e.clientX - track.getBoundingClientRect().left - width / 2;
    thumb.style.transition = 'none';
    thumb.style.opacity = '1';
    thumb.style.transform = `translateX(${Math.min(max, Math.max(min, at))}px)`;
    // Keeps the drag alive past the control's edges. A pointer the engine no
    // longer tracks (a cancelled touch) cannot be captured, which is fine.
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }
  };
  const onTrackUp = (e: React.PointerEvent) => {
    const held = drag.current;
    const track = scopeTrack.current;
    if (!held || held.id !== e.pointerId) return;
    drag.current = null;
    if (track) {
      delete track.dataset.dragging;
      if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId);
    }
    if (!held.moved) return;
    // The segment whose middle is nearest where the pointer let go.
    let pick = scopes[0]?.value;
    let nearest = Number.POSITIVE_INFINITY;
    for (const scope of scopes) {
      const button = scopeButtons.current.get(scope.value);
      if (!button) continue;
      const box = button.getBoundingClientRect();
      const away = Math.abs(box.left + box.width / 2 - e.clientX);
      if (away < nearest) {
        nearest = away;
        pick = scope.value;
      }
    }
    window.setTimeout(() => {
      dragged.current = false;
    }, 0);
    if (pick) selectScope(pick);
  };
  const selectScope = (value: string) => navigate(value === selected ? '/search' : `/search?scope=${value}`);

  const search = (value: string) => {
    if (inPlace) return; // already applied per keystroke below; Enter just confirms
    const trimmed = value.trim();
    if (!trimmed) return navigate('/search');
    navigate(`/search?q=${encodeURIComponent(trimmed)}${selected ? `&scope=${selected}` : ''}`);
  };

  const searchInPlace = (value: string) => {
    const next = new URLSearchParams(params);
    if (value.trim()) next.set('q', value.trim());
    else next.delete('q');
    setParams(next, { replace: true });
  };

  return (
    // Below 1000px the field takes the free space and the scope control keeps
    // the right edge; above it, equal side columns centre the field exactly.
    // The phone's top bar owns the top row, so the toolbar sits under it.
    <div
      data-tauri-drag-region
      className="chrome-dim relative z-10 grid h-(--toolbar-height) flex-none grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-5 select-none max-sm:mt-(--mobile-top-bar-height) lg:grid-cols-[1fr_minmax(0,421px)_1fr]"
    >
      <div className="col-start-1 min-w-0 lg:col-start-2">
      {!inPlace && (
        <SearchField
          initial={query}
          placeholder={placeholder}
          onSearch={search}
          suggest
        />
      )}
      </div>
      <div className="col-start-2 flex items-center justify-self-end gap-2 lg:col-start-3">
      {onPlaylists && <PlaylistsFilterMenu filter={params.get('filter') ?? ''} sort={params.get('sort') ?? ''} />}
      {inPlace && (
        <div className="w-[260px]">
          <SearchField
            initial={query}
            placeholder={onPlaylists ? 'Find in All Playlists' : inPlaceLabel[routePath]}
            onSearch={search}
            suggest={false}
            onInputChange={searchInPlace}
          />
        </div>
      )}
        {!inPlace && (
          <div
            ref={scopeTrack}
            data-glass-host
            className="relative flex items-center gap-px rounded-pill p-[3px]"
            role="radiogroup"
        aria-label="Search scope"
            onPointerDown={onTrackDown}
            onPointerMove={onTrackMove}
            onPointerUp={onTrackUp}
            onPointerCancel={onTrackUp}
      >
            <AppGlass swell={false} />
        <div
              ref={scopeThumb}
          aria-hidden
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-0 rounded-pill bg-segmented-selected shadow-[0_1px_3px_#00000026,0_0_0_0.5px_#0000001a,inset_0_0.5px_0_#ffffff66] transition-[transform,width,scale] duration-300 ease-[cubic-bezier(0.34,1.32,0.64,1)] in-data-dragging:scale-105 in-data-dragging:duration-100"
              style={{ opacity: 0 }}
        />
        {scopes.map((scope) => (
          <button
            key={scope.value}
            ref={(el) => {
                  if (el) scopeButtons.current.set(scope.value, el);
                  else scopeButtons.current.delete(scope.value);
            }}
                role="radio"
                aria-checked={scope.value === selected}
                onClick={() => {
                  if (dragged.current) return;
                  selectScope(scope.value);
                }}
                className={`relative z-[1] h-[26px] rounded-pill px-3 type-callout-emphasized whitespace-nowrap transition-colors ${
              scope.value === selected ? 'text-primary' : 'text-secondary hover:text-primary'
            }`}
          >
            {scope.label}
          </button>
        ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The All Playlists filter menu (Music's library filter): All Playlists /
 * Only Favourites, then a Sort Options flyout. "Recently Played" is not
 * offered because the model carries no per-playlist play data. State lives in
 * the page's URL params, so the toolbar and the page read one source.
 */
function PlaylistsFilterMenu({ filter, sort }: { filter: string; sort: string }) {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const sortRowRef = useRef<HTMLDivElement>(null);

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Filter and sort playlists"
        className="grid size-8 flex-none place-items-center rounded-full bg-segmented text-secondary hover:text-primary"
      >
        <ListFilter size={15} strokeWidth={2} />
      </button>
      {open && buttonRef.current && (
        <Menu
          anchor={buttonRef.current}
          placement="below-end"
          onClose={() => {
            setOpen(false);
            setSortOpen(false);
          }}
          label="Filter and sort playlists"
        >
          <MenuItem
            checked={filter !== 'favourites'}
            onSelect={() => {
              set('filter', '');
              setOpen(false);
            }}
          >
            All Playlists
          </MenuItem>
          <MenuItem
            checked={filter === 'favourites'}
            onSelect={() => {
              set('filter', 'favourites');
              setOpen(false);
            }}
          >
            Only Favourites
          </MenuItem>
          <MenuSeparator />
          <div ref={sortRowRef}>
            <MenuItem checked={undefined} trailing={<ChevronRight size={14} />} onSelect={() => setSortOpen((v) => !v)}>
              Sort Options
            </MenuItem>
          </div>
        </Menu>
      )}
      {open && sortOpen && sortRowRef.current && (
        <Menu anchor={sortRowRef.current} placement="left-start" onClose={() => setSortOpen(false)} label="Sort playlists">
          <MenuItem
            checked={sort === 'name'}
            onSelect={() => {
              set('sort', 'name');
              setOpen(false);
              setSortOpen(false);
            }}
          >
            Name
          </MenuItem>
          <MenuItem
            checked={sort === 'added'}
            onSelect={() => {
              set('sort', 'added');
              setOpen(false);
              setSortOpen(false);
            }}
          >
            Date Added
          </MenuItem>
        </Menu>
      )}
    </>
  );
}
