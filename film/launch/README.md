# The launch film

59 seconds, classical pieces only, cut on the beats of the music under it. It opens on the three notes of Rachmaninoff's
Prelude in C-sharp minor and comes back to them. The app is filmed frame by frame: `clock.js` stops its clock, a bot plays
the notes, and each step of 1/30 s is a screenshot, so picture and sound stay together. The app plays its own soundtrack.

```bash
mkdir -p audio takes scenes test
# with the ordinary build running (pnpm play), not the release build: the film needs its test hooks
python3 render_audio.py                   # audio/*.wav, every piece as Play mode plays it
python3 mix.py                            # audio/mix-raw.wav, laid on the timeline
ffmpeg -i audio/mix-raw.wav -af "volume=1.5dB,alimiter=limit=0.84:attack=3:release=80:level=disabled,aresample=48000" -c:a pcm_s24le audio/mix.wav
python3 mkmid.py                          # the file that is imported in one of the shots
python3 cap.py lesson,minuet,farmer,fur-elise-full,mozart-alla-turca,library,home,lessons,riff,notehunt,tandem,import,results,clair
python3 cards.py                          # the opening staff, the captions, the end card
python3 cut.py                            # cadenza-launch.mp4
```

| File | What it is |
|---|---|
| `timeline.py` | The cut: pieces, shots, captions. Every time is a beat of a piece. Change it here first |
| `takes.py` | What happens in each shot |
| `cap.py`, `cap_bot.py`, `clock.js` | The camera, the player, the clock |

It needs Python with `playwright`, `numpy`, `soundfile` and `mido`, and `ffmpeg`. `CADENZA_URL` points it at another
address. The three keyboard shots at the end are from the first film (`film/out/Cadenza_launch_90s.mp4`, made in Blender by
`film/hero/scene.py`), which is not in the repository.
