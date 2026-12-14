// Emblems. The Urtext edition uses engraved ink plates named `ink-*` in the manifest; the brass-painted emblems of
// the concert-grand build are no longer drawn. Anything missing falls back to a typeset mark (a numeral or an
// initial in an engraved roundel), which is the default look.

import { useSyncExternalStore } from 'react';

type Manifest = Record<string, { src: string; w: number; h: number }>;
let manifest: Manifest = {};
const subs = new Set<() => void>();

const artBase = `${import.meta.env.BASE_URL}art/`;
void fetch(`${artBase}manifest.json`)
  .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : {}))
  .then((m) => {
    manifest = m;
    for (const s of subs) s();
  })
  .catch(() => undefined);

function useManifest(): Manifest {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => manifest,
  );
}

export function artUrl(name: string): string | null {
  const e = manifest[`ink-${name}`];
  return e ? artBase + e.src : null;
}

export function Art({ name, fallback, className, size }: { name: string; fallback: string; className?: string; size?: number }) {
  const m = useManifest();
  const e = m[`ink-${name}`];
  if (!e) {
    return (
      <span className={`ph ${className ?? ''}`} aria-hidden="true" style={size ? { width: size, height: size } : undefined}>
        {fallback}
      </span>
    );
  }
  return <img className={className} src={artBase + e.src} alt="" aria-hidden="true" width={size} height={size} draggable={false} />;
}
