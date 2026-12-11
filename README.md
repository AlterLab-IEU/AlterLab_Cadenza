# Cadenza

A piano learning game from AlterLab. Take the course from "where is C" to your first pieces, learn repertoire on a 3D
note highway whose difficulty grows phrase by phrase, loop the hard bars in the Riff Repeater, play with a band that
follows your hands, and train reading, chords, ear, touch and scales in five short games. Built for a USB MIDI keyboard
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
| `pnpm install`, then `pnpm play` or `pnpm dev` | The same two, anywhere else. |

Both launchers use the same address on purpose: saved progress belongs to the address, so it is the same in both. Run
one at a time.

Chrome asks to allow MIDI devices the first time. Allow it. If another program (a DAW, MIDI-OX) holds the MIDI port,
close it: Windows gives the port to one program at a time.

## What is in it

- **Lessons.** A course of 21 lessons: the keyboard, the musical alphabet, hands, beat, note values, the staff,
  accidentals, the major scale, chords and dynamics, then pieces taught phrase by phrase (a first piece, Minuet in G,
  Für Elise, Prelude in C, Prelude in E minor, Brass Tacks, The Happy Farmer, Gymnopédie No. 1, Mozart's Alberti
  bass), and it ends with a first solo and the blues. A lesson is done when its last step has been played, not when
  it has been opened.
- **Repertoire.** 25 pieces, each with levels that add notes as you get them right, one hand or both.
  - *Songs:* Ode to Joy, Amber Hour and Opening Night (originals, full band).
  - *Classical:* Schumann's Melody and The Happy Farmer, Minuet in G (BWV Anh. 114), the Für Elise theme, Chopin's
    Preludes in A major and E minor and the opening of the Nocturne in E-flat, Bach's Prelude in C (opening) and
    Invention No. 1, Satie's Gymnopédie No. 1, Burgmüller's Arabesque, Clementi's Sonatina in C (first movement), the
    exposition of Mozart's Sonata K. 545, and Rachmaninoff's Prelude in C-sharp minor, complete and in the launch
    film's 90-second edit.
  - *Jazz and ragtime:* Brass Tacks, Verdigris, Salt Air and Lanterns (originals), The Entertainer and Maple Leaf Rag.
  - *Exercises:* Hanon No. 1, and scales in Scale Runner.

  Import any `.mid`: two tracks become two hands, otherwise the split is at C4, and the import says which tracks it
  left out.
- **Session.** Pick a key, a scale and a groove. Play a chord or a bass note with the left hand and the band follows;
  play softly and it thins out, dig in and it builds. With Trade on, the band's piano plays two bars and you answer in
  the next two.
- **Training.** Note Hunt (keyboard geography and sight-reading), Chord Siege (chord shapes in any inversion), Echo
  (play back what you hear), Updraft (touch, pp to ff) and Scale Runner (evenness and tempo). Space or Esc pauses a
  game; leaving one keeps its score if it is a best.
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
| - / = | Speed down / up |
| A row, with W E T Y U O P for the black keys | Piano from C4 when no MIDI keyboard is connected |
| Z / X | Octave down / up |
| Shift / Alt | Loud / soft on the computer keyboard |
| Tab | Sustain pedal, only while playing. On menus Tab moves the focus as usual. |

## Oxygen 61 tips

- Turn **Smart Chord** and **Smart Scale** off. They add or bend notes, and the judge hears what the keyboard sends.
- The pads on channel 10 play the session drum kit live.
- Any knob or fader can be mapped in Settings (MIDI learn): band intensity, speed, Riff Repeater, restart phrase.
- The sustain pedal input works everywhere.

## Your data

Levels, bests, lesson progress, the practice log, settings, calibration and imported MIDI files live in the browser,
tied to `http://localhost:5230` and to the Chrome profile. Another port, another profile or "clear site data" starts
from nothing. **Settings, Your data** saves everything to one file and restores it.

## Build and test

```
pnpm typecheck
pnpm test        # theory, repertoire, fingering, course data, and the game itself played by a bot on a fake clock
pnpm build
```

The game-loop tests (`tests/learn.test.ts`, `tests/fit.test.ts`, `tests/flow.test.ts`) run the real mode controllers
with no screen and no sound; the rig is `tests/helpers/harness.ts`.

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
- Music: the classical and ragtime compositions are public domain. Amber Hour, Opening Night, Brass Tacks, Verdigris,
  Salt Air and Lanterns are original to Cadenza.
- Score data. The classical and ragtime pieces in `src/music/data/` are generated by `scripts/import-score.py` from
  Mutopia Project LilyPond files kept in `scripts/scores/` (updated with convert-ly). Grace notes and ornaments are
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
  | Prelude Op. 3 No. 2 (and the film edit) | rach-prelude-op3-no2, Petro Kostandy | Not stated | CC BY-SA 4.0 |

  The note data derived from the share-alike files (the Invention, the Nocturne, the two Schumann pieces, the Mozart
  and the Rachmaninoff) is shared under the same licence as its source. The Prelude in C and Für Elise data are
  AlterLab's own, checked against the Mutopia editions.
- Rocksmith is a trademark of Ubisoft. Cadenza is not affiliated with it; it borrows ideas, not assets.
