'use client';

import { BASE } from '../links';
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { content, type Lang } from '../content';
import { createPlayer } from './player';

/** Milliseconds: the action, then a moment to look at the result. */
const RUN = 5000;
const HOLD = 1800;

/** The app at the top of the page, playing by itself, one view after the other. */
export function Showcase({ lang }: { lang: Lang }) {
  const t = content[lang].showcase;
  const screen = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const played = useRef(0);
  const player = useRef<ReturnType<typeof createPlayer>>(null);
  const ready = useRef(false);
  const view = t.views[index];

  useEffect(() => {
    played.current = 0;
    ready.current = false;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = createPlayer(screen.current!, `${BASE}/scenes/${lang}/${view.scene}`, () => {
      ready.current = true;
      next.set(still ? 1 : 0);
    });
    player.current = next;
    if (still) setPlaying(false);
    return () => next.destroy();
  }, [lang, view.scene]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let visible = true;
    const seen = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    seen.observe(screen.current!);
    const tick = (now: number) => {
      if (visible && ready.current) played.current += Math.min(now - last, 100);
      last = now;
      player.current?.set(played.current / RUN);
      if (played.current > RUN + HOLD) {
        played.current = 0;
        setIndex((i) => (i + 1) % t.views.length);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [playing, t]);

  return (
    <div className="showcase">
      <div className="f-screen" ref={screen} aria-hidden />
      <div className="tabs-bar" role="group" aria-label={t.label}>
        {t.views.map((v, i) => (
          <button key={v.scene} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>
            {v.name}
          </button>
        ))}
        <button type="button" aria-label={playing ? t.pause : t.play} title={playing ? t.pause : t.play} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
        </button>
      </div>
    </div>
  );
}
