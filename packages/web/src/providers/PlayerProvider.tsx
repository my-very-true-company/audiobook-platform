'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { errorCode, errorMessage, get, post } from '@/lib/api';
import type { Grant } from '@/types/api';
import { useToast } from './ToastProvider';

/**
 * One audio element for the whole app. Audio URLs are short-lived grants
 * issued by the API after its access policy allows playback; nothing here
 * decides who may listen.
 */
export interface Track {
  /** unique key: `episode:<id>` or `sample:<id>` */
  key: string;
  kind: 'episode' | 'sample';
  title: string;
  subtitle: string;
  cover?: { title: string; author?: string; tone?: string | null };
  editionId?: string;
  episodeId?: string;
  episodeNumber?: number;
  /** ordered episodes of the edition, for next/previous */
  queue?: { id: string; number: number; title: string; listenable: boolean }[];
  grant: () => Promise<Grant>;
  startAt?: number;
}

interface PlayerState {
  track: Track | null;
  playing: boolean;
  position: number;
  duration: number;
  speed: number;
  loading: boolean;
  sleepAt: number | null; // epoch ms, or -1 = end of chapter
}

interface PlayerApi extends PlayerState {
  play: (track: Track) => Promise<void>;
  toggle: () => void;
  pause: () => void;
  seek: (sec: number) => void;
  skip: (delta: number) => void;
  setSpeed: (s: number) => void;
  setSleep: (minutes: number | 'chapter' | null) => void;
  next: () => void;
  previous: () => void;
  isCurrent: (key: string) => boolean;
}

const PlayerContext = createContext<PlayerApi | null>(null);
const REPORT_EVERY_MS = 30_000;

export function PlayerProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const audio = useRef<HTMLAudioElement | null>(null);
  const listened = useRef(0); // seconds not yet reported
  const lastTick = useRef<number | null>(null);
  const [state, setState] = useState<PlayerState>({
    track: null,
    playing: false,
    position: 0,
    duration: 0,
    speed: 1,
    loading: false,
    sleepAt: null,
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const a = new Audio();
    a.preload = 'metadata';
    audio.current = a;
    const onTime = () => {
      const now = performance.now();
      if (lastTick.current !== null && !a.paused) listened.current += Math.min(5, (now - lastTick.current) / 1000);
      lastTick.current = now;
      setState((s) => ({ ...s, position: a.currentTime, duration: Number.isFinite(a.duration) ? a.duration : s.duration }));
      const { sleepAt } = stateRef.current;
      if (sleepAt && sleepAt > 0 && Date.now() >= sleepAt) {
        a.pause();
        setState((s) => ({ ...s, sleepAt: null }));
      }
    };
    const onPlay = () => setState((s) => ({ ...s, playing: true, loading: false }));
    const onPause = () => {
      lastTick.current = null;
      setState((s) => ({ ...s, playing: false }));
    };
    const onEnded = () => {
      void report(true);
      if (stateRef.current.sleepAt === -1) {
        setState((s) => ({ ...s, sleepAt: null, playing: false }));
        return;
      }
      nextRef.current();
    };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onEnded);
    return () => {
      a.pause();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Listening is reported so the API can track progress, statistics and rating eligibility. */
  const report = useCallback(async (completed = false) => {
    const t = stateRef.current.track;
    if (!t || t.kind !== 'episode' || !t.episodeId) return;
    const sec = Math.round(listened.current);
    if (sec < 1 && !completed) return;
    listened.current = 0;
    await post('/listening/progress', {
      episodeId: t.episodeId,
      positionSec: Math.round(audio.current?.currentTime ?? 0),
      listenedSec: Math.min(sec, 3600),
      completed: completed || undefined,
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    const id = setInterval(() => void report(), REPORT_EVERY_MS);
    const onHide = () => void report();
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(id);
      window.removeEventListener('pagehide', onHide);
    };
  }, [report]);

  const play = useCallback(
    async (track: Track) => {
      const a = audio.current;
      if (!a) return;
      if (stateRef.current.track?.key === track.key) {
        void a.play();
        return;
      }
      await report();
      setState((s) => ({ ...s, track, loading: true, position: track.startAt ?? 0, duration: 0 }));
      try {
        const grant = await track.grant();
        a.src = grant.url;
        a.playbackRate = stateRef.current.speed;
        if (track.startAt) a.currentTime = track.startAt;
        setState((s) => ({ ...s, duration: grant.durationSec || s.duration }));
        await a.play();
      } catch (e) {
        const code = errorCode(e);
        setState((s) => ({ ...s, loading: false, playing: false, track: s.track?.key === track.key ? null : s.track }));
        toast.error(
          code === 'playback.not_entitled'
            ? 'برای شنیدن این فصل، نسخهٔ کامل را بخرید.'
            : code === 'playback.login_required'
              ? 'برای شنیدن وارد حساب شوید.'
              : code === 'media.not_ready'
                ? 'فایل صوتی هنوز آماده نیست.'
                : errorMessage(e),
        );
      }
    },
    [report, toast],
  );

  const stepEpisode = useCallback(
    (dir: 1 | -1) => {
      const t = stateRef.current.track;
      if (!t?.queue || t.episodeNumber === undefined) return;
      const list = t.queue.filter((q) => q.listenable).sort((a, b) => a.number - b.number);
      const i = list.findIndex((q) => q.number === t.episodeNumber);
      const target = list[i + dir];
      if (!target) return;
      void play({
        ...t,
        key: `episode:${target.id}`,
        episodeId: target.id,
        episodeNumber: target.number,
        title: t.title,
        subtitle: t.subtitle.replace(/فصل [۰-۹]+/, `فصل ${target.number.toLocaleString('fa-IR')}`),
        grant: () => get<Grant>(`/playback/episodes/${target.id}`),
        startAt: 0,
      });
    },
    [play],
  );
  const nextRef = useRef<() => void>(() => undefined);
  nextRef.current = () => stepEpisode(1);

  const api = useMemo<PlayerApi>(
    () => ({
      ...state,
      play,
      toggle: () => {
        const a = audio.current;
        if (!a || !state.track) return;
        if (a.paused) void a.play();
        else a.pause();
      },
      pause: () => audio.current?.pause(),
      seek: (sec) => {
        if (audio.current) audio.current.currentTime = Math.max(0, sec);
      },
      skip: (delta) => {
        if (audio.current) audio.current.currentTime = Math.max(0, audio.current.currentTime + delta);
      },
      setSpeed: (s) => {
        if (audio.current) audio.current.playbackRate = s;
        setState((st) => ({ ...st, speed: s }));
      },
      setSleep: (m) =>
        setState((st) => ({ ...st, sleepAt: m === null ? null : m === 'chapter' ? -1 : Date.now() + m * 60_000 })),
      next: () => stepEpisode(1),
      previous: () => stepEpisode(-1),
      isCurrent: (key) => state.track?.key === key,
    }),
    [state, play, stepEpisode],
  );

  return <PlayerContext.Provider value={api}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer outside PlayerProvider');
  return ctx;
}
