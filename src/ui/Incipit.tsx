// The opening bars of a piece, engraved: the same grand staff the play screen follows, held still. Shown on the
// songs page and on the home screen's featured piece, so a piece is seen before it is played.

import { useEffect, useRef } from 'react';
import { ScoreStrip } from './scoreStrip';
import type { Song } from '../music/song';

export function Incipit({ song, height = 132, label }: { song: Song; height?: number; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const strip = new ScoreStrip();
    strip.attach(c);
    const first = song.notes.length ? song.notes[0].t : 0;
    // start on the bar line of the first note's bar, so a pickup reads as a pickup
    let from = first;
    for (const b of song.beats) if (b.bar && b.t <= first + 1e-6) from = b.t;
    const draw = () => strip.draw({ song, s: from, from, state: () => 'pending', fingers: null, dynamics: [] });
    draw();
    void document.fonts?.ready.then(draw);
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => {
      ro.disconnect();
      strip.detach(c);
    };
  }, [song]);
  return <canvas ref={ref} className="incipit" style={{ height }} role="img" aria-label={label ?? `The opening of ${song.title}, engraved`} />;
}
