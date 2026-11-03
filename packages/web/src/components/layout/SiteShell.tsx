'use client';

import type { ReactNode } from 'react';
import { usePlayer } from '@/providers/PlayerProvider';
import { Header } from './Header';
import { Footer } from './Footer';
import { MiniPlayer } from './MiniPlayer';

/** Listener chrome: header, page, footer, docked mini player. */
export function SiteShell({ children, footer = true }: { children: ReactNode; footer?: boolean }) {
  const { track } = usePlayer();
  return (
    <div className={track ? 'pb-[84px]' : undefined}>
      <Header />
      <main>{children}</main>
      {footer && <Footer />}
      <MiniPlayer />
    </div>
  );
}
