# Cadenza

A piano learning game from AlterLab. Take the course from "where is C" to your first pieces, learn repertoire on a 3D
note highway whose difficulty grows phrase by phrase, loop the hard bars in the Riff Repeater, play with a band that
follows your hands, and train reading, chords, ear, touch, scales and the two hands together in six short games. Built for a USB MIDI keyboard
(developed on an M-Audio Oxygen 61); the computer keyboard works as a fallback.

The game design follows what makes Rocksmith work as a teacher, translated to piano: per-phrase dynamic difficulty
with hysteresis, a riff repeater with speed and accelerator, a band whose intensity follows your playing, and
skill-specific mini-games.

The look is an Urtext edition: paper, ink, a red pencil for what needs attention and a blue one for the left hand. EB
Garamond for words, Inter for labels, Bravura for the music. No glow.

## Run

| | |
| --- | --- |
| `start-cadenza.bat` | To play. Builds the game and serves the built copy in Chrome at http://localhost:5230. The page does not reload when files in the folder change. Close the window to stop it. |
| `dev-cadenza.bat` | To work on it. The Vite dev server with hot reload, same address. Every saved edit reloads the page, so do not practise on this one. |
| `pnpm install --frozen-lockfile`, `pnpm run setup`, then `pnpm play` or `pnpm dev` | The same two, anywhere else. Setup prepares the piano recordings, which are excluded from Git. |

Both launchers use the same address on purpose: saved progress belongs to the address, so it is the same in both. Run
one at a time.

Choose **Lift the fallboard** and allow MIDI access in the browser, or choose **Use computer keys** to skip the
permission request. To add a piano later, open **Settings** and choose **Connect MIDI keyboard**. If the port is
busy, close any other app using the keyboard and try again.

## What is in it

- **Lessons.** The 35 lessons take you from finding middle C to reading music, playing with both hands and
  improvising. Practise rests and offbeats against a click, read intervals in both clefs, compare natural and
  harmonic A minor, and change the bass note to hear a chord inversion. Choose **Pieces** for 18 guided studies,
  including Hanon No. 1, Amber Hour, Salt Air and Opening Night, or use **With a lesson** in the song library.
  Try **Frère Jacques** to learn a round. Use **Hear it** to listen, follow the blue key and finger numbers,
  then practise the left-hand echo twice before playing both parts. The score shows the part to play in darker ink.
- **Repertoire.** The library has 30 pieces, each with levels that add notes as you get them right, one hand or both.
  - *Songs* include Ode to Joy, Twinkle, Twinkle, Little Star, Frère Jacques, Amazing Grace and When the Saints Go
    Marching In, plus four originals called Amber Hour, Opening Night, Paper Boats and Night Train. Try Paper Boats
    for a solo waltz or Night Train for a syncopated riff with a funk band.
  - *Classical:* Schumann's Melody and The Happy Farmer, Minuet in G (BWV Anh. 114), the Für Elise theme, Chopin's
    Preludes in A major and E minor and the opening of the Nocturne in E-flat, Bach's Prelude in C (opening) and
    Invention No. 1, Satie's Gymnopédie No. 1, Burgmüller's Arabesque, Clementi's Sonatina in C (first movement), the
    exposition of Mozart's Sonata K. 545, and Rachmaninoff's Prelude in C-sharp minor, complete.
  - *Jazz and ragtime:* Brass Tacks, Verdigris, Salt Air and Lanterns (originals), The Entertainer and Maple Leaf Rag.
  - *Exercises:* Hanon No. 1, and scales in Scale Runner.

  Import any `.mid`: two tracks become two hands, otherwise the split is at C4, and the import says which tracks it
  left out. The library keeps the original pitches. Each time you start a song, the playing part is fitted to
  your current keyboard. An import used on 61 keys can recover the full A0 to C8 range on an 88-key piano.
- **Session.** Pick a key, a scale, a groove and your own sound (grand piano, electric piano, organ, clavinet,
  vibraphone, synth lead or strings). Every key of the scale is marked in red pencil with its note name or scale
  degree, the tonic filled, and the notes of the band's chord are underlined in blue, so you can see which keys belong
  to the jam. Play a chord or a bass note with the left hand and the band follows; play softly and it thins out, dig
  in and it builds. The band has three kits (studio, brushes, drum machine), three basses (electric, upright, synth)
  and eight keys voices, with eight one-touch bands. With Trade on, the band's piano plays two bars and you answer in
  the next two. The tempo can be nudged while you play; a jam ends with how long you played and how much of it was in
  the scale.
- **Training.** Note Hunt (keyboard geography and sight-reading), Chord Siege (chord shapes in any inversion), Echo
  (play back what you hear), Updraft (touch, pp to ff), Scale Runner (evenness and tempo) and Tandem (hands
  together). Space or Esc pauses a game; leaving one keeps its score if it is a best.
- **Tandem.** For the player whose hands are fine apart and fall apart together. Twelve two-bar patterns for five
  fingers a hand (thumbs on C and G, nothing moves), ordered by how the hands relate: mirrored fingers, parallel
  notes, one hand holding, one hand twice as fast, hands that never meet, a broken chord under a tune, a
  syncopation, three against two. Two rhythms practised apart do not add up to the two at once; what is learned is
  one combined rhythm (both, left, right), so the card beside the highway shows every rung as that one rhythm. A
  coach decides each pass: a new rhythm is heard once, the rung is walked note by note with no clock, then played
  with the click from 60% of its tempo, and clean passes raise it. Clean means the notes and the landing: where
  the hands play together they must arrive within 70 ms of each other (measured between the two key presses, so
  audio delay does not enter into it). A hand that keeps slipping in the combination is sent off alone for a pass
  while the piano plays the other. Two clean passes at the goal tempo clear a rung. `-` and `=` set the tempo by
  hand; the coach carries on from there.
- **Calibrate.** Play along with a click; the measured offset is applied to judging. It can also be set by hand in
  Settings. Do it once on a new setup: the home page reminds you until you have.

## How playing is judged

- A note counts when the right key goes down inside its window. A wrong key counts against accuracy and breaks the
  streak. A right key struck too early or too late is a miss, not also a wrong key.
- **Note by note** (the song waits for you) is practice: it shows accuracy and wrong keys, and it does not set bests,
  mastery or levels.
- Tempo is part of the result. A run below written tempo scores and counts for its share of the tempo: a clean run at
  60 % is worth 60 %.
- Restarting a phrase takes back what that attempt earned.
- Riff Repeater loops judge only the notes inside the loop.
- The song pauses by itself when the window is hidden, when frames stop arriving, or when the MIDI keyboard is
  unplugged. The screen is kept awake while you play.
- A piece that does not fit your keyboard is folded into range note by note; the whole piece moves an octave only when
  much of it lies outside. Folded notes sound as written. Where folding would put two notes on one key at the same
  moment, they become one.

Not judged yet: how long a note is held (releasing early costs nothing) and the pedal. Pedal marks are drawn in the
margin of pieces that have them.

## Controls

| Key | Action |
| --- | --- |
| Space | Pause (song and games), mute the band (session) |
| Esc | Pause a game, otherwise back |
| R | Restart the phrase |
| Q | Riff Repeater |
| - / = | Speed down / up; in a session, tempo down / up from the next bar |
| N | Session: note names, degrees or colour only on the keys |
| 1 to 7 | Session: your sound (grand, electric piano, organ, clavinet, vibraphone, synth lead, strings) |
| A row, with W E T Y U O P for the black keys | Piano from C4 when no MIDI keyboard is connected |
| Z / X | Octave down / up |
| Shift / Alt | Loud / soft on the computer keyboard |
| Tab | Sustain pedal, only while playing. On menus Tab moves the focus as usual. |

## MIDI keyboards

1. Plug in the keyboard. With more than one device connected, pick the piano under **Settings → MIDI input**.
2. Check **Keyboard range** on Home or in Settings. **Auto** looks for a key count in the device name.
   [Web MIDI port information](https://www.w3.org/TR/webmidi/#midiport-interface) has no dedicated key count.
   For an Oxygen 61 at its normal octave choose **61 keys (C2–C7)**. For a full piano choose **88 keys (A0–C8)**.
3. Unidentified ports start at 61 keys. Use **Auto** and play the lowest and highest keys in Settings. Cadenza remembers
   A0 and C8 as a full piano. For a different span choose **Use seen range**. **Measure again** clears the
   observed endpoints. **Auto** clears the saved override for the active input.
4. Ranges are saved per MIDI port in this browser. Check again if the computer gives a keyboard a new port ID.
   When switching instruments during play, return to the menu and restart the piece to use the new range.
   Use **No camera movement** under Settings to keep the entire keyboard in view.

### Oxygen 61 tips

- Turn **Smart Chord** and **Smart Scale** off. They add or bend notes, and the judge hears what the keyboard sends.
- The pads on channel 10 play the session drum kit live.
- Any knob or fader can be mapped in Settings (MIDI learn): band intensity, speed, Riff Repeater, restart phrase.
- The sustain pedal input works everywhere.

## Your data

Levels, bests, lesson progress, the practice log, settings, calibration and imported MIDI files live in the browser,
tied to the site's address and browser profile. The local app at `http://localhost:5230`, the release preview on
port 5231 and a hosted site have separate saves. There is no account sync. Clearing site data removes the local
copy. Under **Settings → Your data**, choose **Save a backup** to download a copy. **Restore** checks the
file and its MIDI tracks before asking you to confirm. **Replace** overwrites this profile's Cadenza progress,
settings and imported files, including removing imports absent from the backup. Save a copy first to keep both sets.

## Build and test

```
pnpm typecheck
pnpm test        # music, lessons, backup and restore, and the game played by a bot on a fake clock
pnpm build
```

The game-loop tests (`tests/learn.test.ts`, `tests/fit.test.ts`, `tests/flow.test.ts`, `tests/tandem.test.ts`) run the
real mode controllers with no screen and no sound; the rig is `tests/helpers/harness.ts`.

## Public build

Run `pnpm run setup` to prepare recordings and `pnpm build:release` to test, typecheck and build the static
site in `dist-release/`. This build requires a complete piano bank and includes the credits and dependency
notices. Use `pnpm preview:release` to try it at [localhost:5231](http://localhost:5231/).
Keep the ordinary `dist/` build for local play and film capture. See the [launch checklist](LAUNCH.md) for
hardware testing and HTTPS hosting.

## Art

The edition is typeset: emblems, game cards and badges are numerals and initials in engraved roundels. `Art` in
`src/ui/art.tsx` draws a plate instead when `public/art/manifest.json` has an entry named `ink-<name>`; none exist
yet. `scripts/gen-art.mjs` and `scripts/matte-art.py` are the ComfyUI pipeline (Qwen Image, BiRefNet matte) that
painted the emblems of the earlier concert-grand look; its raw renders stay in `art-src/`, out of git.

## Credits and licences

- Piano: Salamander Grand Piano V3, a Yamaha C5 sampled by Alexander Holm, CC BY 3.0; retuned version by Markus
  Fiedler; SFZ by kinwie (github.com/sfzinstruments/SalamanderGrandPiano). The app ships a four-layer cut built by
  `scripts/build-piano.py`; the launch film plays the full library through `film/piano_render.py`. See
  `public/samples/salamander/CREDITS.txt`. Fallback: Splendid Grand Piano, sampled by Akai and released into the
  public domain (2000), SFZ mapping by kinwie, ogg conversion by smpldsnds (`public/samples/piano/LICENCE.txt`).
  The sample files themselves are not in the repository; `scripts/setup-assets.mjs` builds or fetches them.
- Fonts: EB Garamond and Inter (SIL Open Font License), Bravura (SIL Open Font License, the SMuFL music font), via
  Fontsource.
- The classical and ragtime compositions are public domain. Amber Hour, Opening Night, Paper Boats, Night Train,
  Brass Tacks, Verdigris, Salt Air and Lanterns are original to Cadenza. The songbook includes Cadenza arrangements
  of Frère Jacques, Amazing Grace and When the Saints Go Marching In.
- Score data. The classical and ragtime pieces in `src/music/data/` are generated by `scripts/import-score.py` from
  [Mutopia Project](https://www.mutopiaproject.org/) LilyPond files kept in `scripts/scores/` (updated with convert-ly). Grace notes and ornaments are
  left out; octave doublings below C2 keep only the upper note. Each piece's credit, what it was checked against and
  the readings that were corrected are in `scripts/import-score.py` and on the piece's page in the game.

  | Piece | Mutopia file, typesetter | Edition | Licence |
  | --- | --- | --- | --- |
  | Minuet in G, BWV Anh. 114 | anna-magdalena-04, Allen Garvin | Bach-Gesellschaft | Public domain |
  | Invention No. 1, BWV 772 | bach-invention-01, Jeff Covey | Bach-Gesellschaft | CC BY-SA 3.0 |
  | Prelude Op. 28 No. 4 | Chop-28-4, Magnus Lewis-Smith | Peters, 1879 | Public domain |
  | Prelude Op. 28 No. 7 | Chop-28-7, Magnus Lewis-Smith | Edition Peters | Public domain |
  | Nocturne Op. 9 No. 2, bars 1 to 8 | chopin_nocturne_op9_n2, Renato Biolcati Rinaldi | G. Schirmer, 1881 | CC BY-SA 3.0 |
  | The Entertainer, intro and A strain | entertainer, Chris Sawer | Original edition, 1902 | Public domain |
  | Maple Leaf Rag | maple, Chris Sawer | Original edition, 1899 | Public domain |
  | Melody, Op. 68 No. 1 | schumann-op68-01-melodie, Philippe Hézaine | Breitkopf & Härtel | CC BY-SA 2.5 |
  | The Happy Farmer, Op. 68 No. 10 | schumann-op68-10-gai-laboureur, Philippe Hézaine | Breitkopf & Härtel | CC BY-SA 2.5 |
  | Gymnopédie No. 1 | gymnopedie_1, Evin Robertson | Rouart, Lerolle et Cie | Public domain |
  | Sonatina Op. 36 No. 1, first movement | sonatina-1, Brian D. Rude | Not stated | Public domain |
  | Sonata K. 545, exposition | K545-1, Alejandro Sierra | Breitkopf & Härtel | CC BY-SA 3.0 |
  | Arabesque, Op. 100 No. 2 | 25EF-02, Bas Wassink | Collection Litolff | Public domain |
  | Prelude Op. 3 No. 2 (and the launch film's edit of it, hidden in the library) | rach-prelude-op3-no2, Petro Kostandy | Not stated | CC BY-SA 4.0 |

  The note data derived from the share-alike files (the Invention, the Nocturne, the two Schumann pieces, the Mozart
  and the Rachmaninoff) is shared under the same licence as its source. The Prelude in C and Für Elise data are
  AlterLab's own, checked against the Mutopia editions.
  The applicable licence texts are [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/),
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) and
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Rocksmith is a trademark of Ubisoft. Cadenza is not affiliated with it; it borrows ideas, not assets.
