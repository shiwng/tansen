import type { Track } from '@/data/music/types';


/**
 * The three-tier queue's shape: a port of the Kotlin QueueTimeline types, so
 * the web player names a queue the way the phone and the desktop do.
 *
 * - **context**: the album, playlist or one-off song the user started.
 * - **user**: tracks queued by hand ("Play Next", "Add to Queue").
 * - **autoplay**: the radio that plays on once the rest runs out.
 */

export type QueueTier = 'context' | 'user' | 'autoplay';

export type QueueSourceType = 'album' | 'playlist' | 'artist' | 'library' | 'search' | 'home' | 'radio' | 'queue' | 'other';

/** Where a queue (or a track in it) was started from in the UI. */
export interface QueueSource {
  title: string;
  type: QueueSourceType;
  id?: string | null;
}

export interface QueueEntry {
  /** Assigned once when the track enters the queue and never changed. */
  entryId: string;
  track: Track;
  tier: QueueTier;
  source: QueueSource | null;
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** The upcoming hand-queued rows: what "Clear" removes. Context and AutoPlay stay. */
export function upcomingUserQueueIndices(tiers: readonly QueueTier[], currentIndex: number): number[] {
  return range(Math.max(currentIndex + 1, 0), tiers.length).filter((i) => tiers[i] === 'user');
}
