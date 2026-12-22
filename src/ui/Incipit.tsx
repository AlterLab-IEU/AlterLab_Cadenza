// A preview of the opening or a lesson phrase, using the same grand staff as the play screen.

import { t } from '../core/i18n';
import { useEffect, useRef } from 'react';
import { ScoreStrip } from './scoreStrip';
import { handOk, type HandSel, type Song } from '../music/song';

interface IncipitProps {
  song: Song;
  height?: number;
  label?: string;
  phrase?: number;
  hands?: HandSel;
}

export function Incipit({ song, height = 132, label, phrase, hands = 'both' }: IncipitProps) {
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
    if (phrase !== undefined) from = song.phrases[phrase]?.start ?? from;
    const draw = () => strip.draw({
      song, s: from, from, fingers: null, dynamics: [],
      state: (i) => handOk(hands, song.notes[i].hand) ? 'pending' : 'ghost',
    });
    draw();
    void document.fonts?.ready.then(draw);
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => {
      ro.disconnect();
      strip.detach(c);
    };
  }, [song, phrase, hands]);
  return <canvas ref={ref} className="incipit" style={{ height }} role="img" aria-label={label ?? t('The opening of {title}, engraved', { title: t(song.title) })} />;
}
