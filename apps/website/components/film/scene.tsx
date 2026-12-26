'use client';

import { BASE } from '../links';
import { useEffect, useRef } from 'react';
import type { Lang } from '../content';
import { createPlayer, scrolled, type SceneName } from './player';

/** A part of the app, played by scrolling: it starts when it comes up and is done around the middle of the screen. */
export function Scene({ lang, name }: { lang: Lang; name: SceneName }) {
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = screen.current!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let player: ReturnType<typeof createPlayer> | undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      player?.set(still.matches ? 1 : scrolled(el));
    };
    const ask = () => {
      frame ||= requestAnimationFrame(update);
    };
    // The copy of the app is only loaded when the reader gets close.
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        player = createPlayer(el, `${BASE}/scenes/${lang}/${name}`, update, true);
      },
      { rootMargin: '600px' },
    );
    near.observe(el);
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    return () => {
      near.disconnect();
      removeEventListener('scroll', ask);
      removeEventListener('resize', ask);
      cancelAnimationFrame(frame);
      player?.destroy();
    };
  }, [lang, name]);
  return <div className="f-screen" ref={screen} aria-hidden />;
}
