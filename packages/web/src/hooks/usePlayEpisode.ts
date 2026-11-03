'use client';

import { get } from '@/lib/api';
import type { Grant } from '@/types/api';
import { usePlayer } from '@/providers/PlayerProvider';
import { num } from '@/utils/format';

type QueueItem = { id: string; number: number; title: string; listenable: boolean };

interface EditionRef {
  id: string;
  title: string;
  book: { title: string; author: string; coverTone: string | null };
  narrators: { displayName: string }[];
}

/** Start an episode of an edition in the global player (grant fetched lazily). */
export function usePlayEpisode() {
  const player = usePlayer();
  return async (edition: EditionRef, episode: QueueItem, opts?: { queue?: QueueItem[]; startAt?: number }) => {
    const queue = opts?.queue ?? (await get<QueueItem[]>(`/editions/${edition.id}/episodes`));
    await player.play({
      key: `episode:${episode.id}`,
      kind: 'episode',
      title: edition.book.title,
      subtitle: `فصل ${num(episode.number)}، ${edition.title}، ${edition.narrators.map((n) => n.displayName).join(' و ')}`,
      cover: { title: edition.book.title, author: edition.book.author, tone: edition.book.coverTone },
      editionId: edition.id,
      episodeId: episode.id,
      episodeNumber: episode.number,
      queue,
      startAt: opts?.startAt,
      grant: () => get<Grant>(`/playback/episodes/${episode.id}`),
    });
  };
}
