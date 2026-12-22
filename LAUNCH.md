# Cadenza launch checklist

The current candidate is ready for a small desktop beta. The automated checks use simulated MIDI ports.
Before a wider release, verify the actual instruments and the deployed site. Record the browser, OS, MIDI
port name, detected range and any adjustment needed for each run.

## Build and preview

From the repository root with Node and pnpm installed, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm run setup
pnpm build:release
pnpm preview:release
```

Open [the local preview](http://localhost:5231/). The build runs the tests and type checker, selects a complete
four-layer piano bank, assembles credits and checks for local demo helpers. Check the bank named in the build
output. Setup can fetch the Splendid fallback when the Salamander recordings are absent. A fresh clone needs
access to the samples. For a reproducible listening test, use the same bank on every machine.

## Hardware checks

| Instrument | Normal range | Try |
| --- | --- | --- |
| M-Audio Oxygen 61 | C2–C7, MIDI 36–96 | Reset octave shift and disable Smart Chord and Smart Scale. Check that pads leave the measured piano range alone. |
| Full-size digital piano | A0–C8, MIDI 21–108 | Play both extremes in Settings. Check that both appear with **No camera movement** enabled. Reconnect and confirm the range. |

- [ ] On each keyboard, verify middle C, a quiet and loud note, a chord, note releases and the sustain pedal.
      Run **Calibrate** with the actual speakers or headphones. Listen for delay, duplicate sound and stuck notes.
- [ ] Play **Rests and offbeats** with the click. Complete a guided piece and reopen it after refreshing.
- [ ] Play a slow piece and let one long note go early: the pop-up and the result should both say so. Play a piece
      written with pedal, once with and once without, and check that the pedal line of the result agrees with your foot.
- [ ] After a run choose **Play my take**. Notes, loudness and pedal should be what you played.
- [ ] Import a multi-track MIDI file and give each hand its track. Change the hands afterwards.
- [ ] Import a wide-range MIDI file. Play it on 61 keys, then restart on 88 keys and verify the original pitches.
- [ ] With the piano selected in **MIDI input**, disconnect the other controller. The song should continue.
      Disconnect the selected device while holding a chord. The song should pause and the notes should stop.

## Players

No automated check answers these. Watch, and do not help.

- [ ] A beginner who does not read music does lessons 1 to 4 alone. Note where they stop, and whether they want lesson 5.
- [ ] The same in Turkish, with a Turkish speaker: is anything unclear, or wrong as a music teacher would say it?
- [ ] Someone who plays takes a two- or three-diamond piece to a clean run. Is the judging of long notes fair?
- [ ] The three of them open the app again a day later. Does today's practice list make sense to them?

## Website

`pnpm build:site` runs the tests, builds the release and puts it under `play/` next to the page in `docs/`, all in
`dist-site/`. `pnpm preview:site` serves that at [localhost:5231](http://localhost:5231/). It is static, every address
in it is relative, and it needs HTTPS for MIDI. Building it publishes nothing.

`pnpm publish:site` does the same and then puts it online, as one commit on the `gh-pages` branch. GitHub Pages serves that
branch at [alterlab-ieu.github.io/AlterLab_Cadenza](https://alterlab-ieu.github.io/AlterLab_Cadenza/). A push to `main`
changes nothing there.

- [ ] On the hosted address: the first page plays its three notes, the film plays, **Play in the browser** opens the game,
      and Chrome asks for MIDI there.
- [ ] The same on a Mac: Chrome with a keyboard plugged in, and Safari, which should say it has no Web MIDI.

## Hosted preview

- [ ] Serve the **contents of `dist-release/`** over HTTPS at the root or under a path ending in a slash.
      Keep the directory structure and original filenames. Verify JavaScript, fonts, JSON and Ogg audio load
      with the correct content types. Check **Credits and licences** on the home screen.
- [ ] In a fresh desktop browser profile, test a cold start with MIDI allowed and another with permission denied.
      Try **Use computer keys** and connect MIDI later from Settings. Check the lesson controls at laptop size.
- [ ] Check a second load after updating the hosted files. Refresh the HTML and sample manifests on deploy.
      Keep the previous release available for rollback.
- [ ] Use a disposable profile to save and restore a backup with an imported song. Verify the song and progress
      survive a refresh. Saves are separate for each browser profile, scheme, host and port.
- [ ] Review the bundled music, sample and font credits. Provide a support contact and explain local storage,
      backup, and any data collected by the chosen host before inviting the public.
