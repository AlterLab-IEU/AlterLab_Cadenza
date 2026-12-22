"""Import Cadenza's classical and ragtime pieces from Mutopia LilyPond sources.

    python -I scripts/import-score.py            # render every piece, write src/music/data/<id>.ts
    python -I scripts/import-score.py prelude    # only pieces whose id contains "prelude"

Needs the `lilypond` and `mido` Python packages (pip install lilypond mido). The LilyPond sources in
scripts/scores/ are Mutopia Project files, updated with convert-ly; their typesetters and licences are listed in
PIECES below and in README.md.

Output: src/music/data/<id>.ts, a typed module read by src/music/classics.ts.

Pipeline per piece: LilyPond renders MIDI (one track per staff: upper staff = right hand, lower = left);
slurs and pedal marks come from a listener that runs while the score is engraved (cadenza-listener.ily);
grace notes are dropped (anything off a 1/24-quarter grid), ornaments are not realised (LilyPond does not
play turns, trills or mordents), sub-C2 octave doublings are dropped (the upper octave stays), editorial
corrections are applied from the cross-check against independent encodings (see FIXES), and the notes are
written as [quarter position, midi, duration in quarters, velocity, hand] on the song's own beat grid.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from fractions import Fraction
from pathlib import Path

import lilypond
import mido

ROOT = Path(__file__).resolve().parent.parent
SCORES = ROOT / 'scripts' / 'scores'
OUT = ROOT / 'src' / 'music' / 'data'


@dataclass
class Piece:
    id: str
    title: str
    composer: str
    credit: str
    description: str
    stars: int
    key: str
    bpm: float
    meter: tuple[int, int]
    ly: str  # path under scripts/scores
    category: str = 'classical'
    # Source quarters of the pickup (anacrusis) before bar 1.
    partial: float = 0.0
    # Source quarters per output beat unit (12/8 counts dotted quarters: 1.5).
    unit: float = 1.0
    # Printed time signature when the output counts the bar differently (12/8 counted in four beats).
    written: tuple[int, int] | None = None
    # Keep source notes with onset in [0, cut) (source quarters, performance order).
    cut: float | None = None
    # Notes still sounding at the cut are held to this source position.
    hold_to: float | None = None
    # (source position, hand, from midi, to midi, reason)
    fixes: list[tuple[float, str, int, int, str]] = field(default_factory=list)
    # (from source position, to source position, from hand, to hand, min midi, max midi, reason)
    moves: list[tuple[float, float, str, str, int, int, str]] = field(default_factory=list)
    # (name, first bar, last bar); bar 1 is the first full bar.
    phrases: list[tuple[str, int, int]] = field(default_factory=list)
    # Phrases after the first begin on the pickup into their first bar.
    phrase_pickup: bool = False
    # (offset in the bar in source quarters, count): at that beat the lowest `count` upper-staff notes of a chord are
    # the left hand's (a left hand that leaps from the bass to a chord written on the upper staff).
    lh_chord_beat: tuple[float, int] | None = None
    source: dict[str, str] = field(default_factory=dict)
    # The score writes triplets: they are engraved with a 3.
    tuplets: bool = False
    # Keep the score's tempo changes (written as a tempo map in the data), not just its first tempo.
    tempo_map: bool = False


PIECES: list[Piece] = [
    Piece(
        id='bach-minuet-g',
        title='Minuet in G',
        composer='Christian Petzold (long attributed to J. S. Bach)',
        credit='BWV Anh. 114, from the 1725 Notebook for Anna Magdalena Bach. Notes: Mutopia Project, typeset by '
        'Allen Garvin from the Bach-Gesellschaft edition, public domain. Grace notes and ornaments are left to the player.',
        description='Two voices that talk to each other: a dancing right hand over a walking bass. Three beats in a bar, '
        'the left hand on the downbeats.',
        stars=2,
        key='G major',
        bpm=104,
        meter=(3, 4),
        ly='bach-minuet-g.ly',
        phrases=[('Theme', 1, 4), ('Half cadence', 5, 8), ('Theme', 9, 12), ('Cadence in G', 13, 16),
                 ('Second half, in D', 17, 20), ('Cadence in D', 21, 24), ('Back toward G', 25, 28), ('Final cadence', 29, 32)],
        source={'name': 'Mutopia Project: anna-magdalena-04', 'typesetter': 'Allen Garvin', 'edition': 'Bach-Gesellschaft',
                'licence': 'Public domain', 'checked': 'All 32 bars against Mutopia anna-magdalena-114-115-116 (Stephane Moulun): '
                'right hand identical; the other file differs in left-hand register in six places and has F for F# in bar 29.'},
    ),
    Piece(
        id='bach-invention-1',
        title='Invention No. 1 in C',
        composer='Johann Sebastian Bach',
        credit='BWV 772 (1723). Notes: Mutopia Project, typeset by Jeff Covey from the Bach-Gesellschaft edition, '
        'CC BY-SA 3.0; this note data is shared under the same licence.',
        description='One short subject, passed between the hands, turned upside down and sequenced. Learn each hand '
        'alone first: the ladder builds the right hand, then the left, then both.',
        stars=4,
        key='C major',
        bpm=68,
        meter=(4, 4),
        ly='bach-invention-1.ly',
        phrases=[('Subject', 1, 2), ('Inversions', 3, 4), ('Sequence to G', 5, 6), ('Cadence in G', 7, 8),
                 ('Subject in G', 9, 10), ('Sequence', 11, 12), ('Toward A minor', 13, 14), ('A minor', 15, 16),
                 ('Sequence home', 17, 18), ('Subject returns', 19, 20), ('Final cadence', 21, 22)],
        source={'name': 'Mutopia Project: bach-invention-01', 'typesetter': 'Jeff Covey', 'edition': 'Bach-Gesellschaft',
                'licence': 'CC BY-SA 3.0', 'checked': 'All 22 bars against the Humdrum encoding by David Huron (humdrum-tools/inventions): '
                'all 458 notes identical.'},
    ),
    Piece(
        id='chopin-prelude-4',
        title='Prelude in E minor',
        composer='Frédéric Chopin',
        credit='Op. 28 No. 4 (1839). Notes: Mutopia Project, typeset by Magnus Lewis-Smith from Peters (1879), public '
        'domain; bar 16 follows the first editions (G, not G double sharp; Chopin Institute, CC BY 4.0). Counted in '
        'four here; Chopin writes alla breve.',
        description='A melody that hardly moves over left-hand chords that slip down one note at a time. The lesson is '
        'the left hand: soft, even repeated chords, changing one finger at a time.',
        stars=3,
        key='E minor',
        bpm=54,
        meter=(4, 4),
        ly='chopin-prelude-4.ly',
        partial=1.0,
        fixes=[(63.0, 'R', 81, 79, 'Bar 16, beat 3: the climax note is G (Breitkopf and Catelin first editions, Sapp encoding); '
                                   'the Peters-based file has G double sharp.')],
        moves=[(93.0, 1000.0, 'L', 'R', 51, 127, 'Bars 24 and 25: the inner chords are written cross-staff for the right hand.')],
        phrases=[('Opening', 1, 2), ('Opening, falling', 3, 4), ('Still sinking', 5, 6), ('Half close', 7, 8),
                 ('Lift', 9, 10), ('First cadence', 11, 12), ('Opening again', 13, 14), ('Stretto', 15, 16),
                 ('Climax', 17, 18), ('Falling back', 19, 20), ('Smorzando', 21, 22), ('Close', 23, 25)],
        source={'name': 'Mutopia Project: Chop-28-4', 'typesetter': 'Magnus Lewis-Smith', 'edition': 'Peters, 1879',
                'licence': 'Public domain', 'checked': 'All 25 bars against the Breitkopf and Catelin first editions (Chopin '
                'Institute) and Craig Sapp\'s encoding: one pitch differs (bar 16, corrected); grace notes and staff '
                'placement of the last chords otherwise.'},
    ),
    Piece(
        id='chopin-prelude-7',
        title='Prelude in A major',
        composer='Frédéric Chopin',
        credit='Op. 28 No. 7 (1839). Notes: Mutopia Project, typeset by Magnus Lewis-Smith from Edition Peters, public domain. '
        'The grace note in bar 15 is left out.',
        description='Eight short phrases in the same mazurka rhythm, a dotted figure into two repeated chords. Shape each '
        'one like a breath; the left hand plays the bass and both chords.',
        stars=2,
        key='A major',
        bpm=63,
        meter=(3, 4),
        ly='chopin-prelude-7/chopin_prelude_op28_no7.ly',
        partial=1.0,
        phrase_pickup=True,
        phrases=[('Dominant', 1, 2), ('Tonic', 3, 4), ('Dominant', 5, 6), ('Tonic', 7, 8),
                 ('Dominant', 9, 10), ('The lift to F sharp', 11, 12), ('Two to five', 13, 14), ('Home', 15, 16)],
        source={'name': 'Mutopia Project: Chop-28-7', 'typesetter': 'Magnus Lewis-Smith', 'edition': 'Edition Peters',
                'licence': 'Public domain', 'checked': 'All 16 bars against the Catelin first edition (Chopin Institute): '
                'left hand identical, right hand identical apart from ties and the grace note; the Breitkopf first edition '
                'differs in three notes.'},
    ),
    Piece(
        id='chopin-nocturne-9-2',
        title='Nocturne in E-flat, opening',
        composer='Frédéric Chopin',
        credit='Op. 9 No. 2 (1832), bars 1 to 8. Notes: Mutopia Project, typeset by Renato Biolcati Rinaldi from '
        'Schirmer (1881), CC BY-SA 3.0, and this note data is shared under the same licence; bar 6 follows the three '
        'first editions (D, not D flat; Chopin Institute, CC BY 4.0). Written in 12/8, counted here in four dotted quarters. '
        'Grace notes and the turn in bar 7 are left out.',
        description='A singing line over a left hand that leaps from bass note to chord on every beat. Let the right hand '
        'lead and keep the left hand soft and level.',
        stars=4,
        key='E-flat major',
        bpm=44,
        meter=(4, 4),
        written=(12, 8),
        ly='chopin-nocturne-9-2.ly',
        partial=0.5,
        unit=1.5,
        cut=0.5 + 7 * 6 + 4.5,
        hold_to=0.5 + 8 * 6,
        phrase_pickup=True,
        fixes=[(31.25, 'R', 73, 74, 'Bar 6: D natural in the Kistner, Schlesinger and Wessel first editions; Schirmer has D flat.'),
               (32.75, 'R', 85, 86, 'Bar 6: as above, an octave higher.')],
        phrases=[('Theme', 1, 2), ('Answer', 3, 4), ('Theme, ornamented', 5, 6), ('Cadence', 7, 8)],
        source={'name': 'Mutopia Project: chopin_nocturne_op9_n2', 'typesetter': 'Renato Biolcati Rinaldi',
                'edition': 'G. Schirmer, 1881', 'licence': 'CC BY-SA 3.0', 'checked': 'Bars 1 to 8 against the Kistner, '
                'Schlesinger and Wessel first editions (Chopin Institute): left hand identical to Schlesinger, right hand '
                'identical to all three apart from bar 6 (corrected) and grace notes.'},
    ),
    Piece(
        id='joplin-entertainer',
        title='The Entertainer',
        composer='Scott Joplin',
        category='jazz',
        credit='A ragtime two-step (1902): the introduction and the A strain with its repeat. Notes: Mutopia Project, '
        'typeset by Chris Sawer from the original edition, public domain. In bar 1 the hands play the octaves '
        'together, as in the Sapp encoding.',
        description='Ragtime: the left hand jumps from bass note to chord while the right hand syncopates against it. '
        'Not fast, says Joplin. The ladder starts with the tune alone.',
        stars=4,
        key='C major',
        bpm=76,
        meter=(2, 4),
        ly='joplin-entertainer.ly',
        cut=71.25,
        hold_to=72.0,
        moves=[(0.0, 2.0, 'R', 'L', 0, 76, 'Bar 1: the lower octave is the left hand (Sapp encoding).')],
        phrases=[('Introduction', 1, 4), ('A strain, call', 5, 8), ('A strain, answer', 9, 12), ('A strain, call', 13, 16),
                 ('First ending', 17, 20), ('A strain, call', 21, 24), ('A strain, answer', 25, 28),
                 ('A strain, call', 29, 32), ('Second ending', 33, 36)],
        source={'name': 'Mutopia Project: entertainer', 'typesetter': 'Chris Sawer', 'edition': 'Original edition, 1902',
                'licence': 'Public domain', 'checked': 'Bars 1 to 20 and the second ending against Craig Sapp\'s encoding '
                '(craigsapp/joplin, CC BY-NC-SA 4.0, used for checking only): every pitch and onset identical; the '
                'encodings differ only in which hand takes the intro octaves.'},
    ),
    Piece(
        id='schumann-melody',
        title='Melody',
        composer='Robert Schumann',
        credit='Album for the Young, Op. 68 No. 1 (1848). Notes: Mutopia Project, typeset by Philippe Hézaine, '
        'CC BY-SA 2.5, and this note data is shared under the same licence.',
        description='The first piece of Schumann\'s album for his daughters: a song in the right hand over a quiet second '
        'voice in the left. Let the tune sing above the eighth notes.',
        stars=1,
        key='C major',
        bpm=80,
        meter=(4, 4),
        ly='schumann-melody.ly',
        phrases=[('Melody', 1, 4), ('Melody again', 5, 8), ('Second phrase', 9, 12), ('Return', 13, 16),
                 ('Second phrase again', 17, 20), ('Close', 21, 24)],
        source={'name': 'Mutopia Project: schumann-op68-01-melodie', 'typesetter': 'Philippe Hézaine',
                'edition': 'Breitkopf & Härtel', 'licence': 'CC BY-SA 2.5', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='schumann-happy-farmer',
        title='The Happy Farmer',
        composer='Robert Schumann',
        credit='Album for the Young, Op. 68 No. 10 (1848). Notes: Mutopia Project, typeset by Philippe Hézaine, '
        'CC BY-SA 2.5, and this note data is shared under the same licence.',
        description='The tune is in the left hand, the right hand answers with chords between its notes. A lesson in '
        'letting the bass sing.',
        stars=2,
        key='F major',
        bpm=112,
        meter=(4, 4),
        ly='schumann-happy-farmer.ly',
        partial=0.5,
        phrase_pickup=True,
        phrases=[('Tune in the left hand', 1, 4), ('Tune, to C', 5, 8), ('Middle', 9, 14), ('Middle again, home', 15, 20)],
        source={'name': 'Mutopia Project: schumann-op68-10-gai-laboureur', 'typesetter': 'Philippe Hézaine',
                'edition': 'Breitkopf & Härtel', 'licence': 'CC BY-SA 2.5', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='satie-gymnopedie-1',
        title='Gymnopédie No. 1',
        composer='Erik Satie',
        credit='Gymnopédies (1888), No. 1, the first section. Notes: Mutopia Project, typeset by Evin Robertson, public '
        'domain. The chord on the second beat is written on the upper staff and played by the left hand.',
        description='Slow and sorrowful, says Satie. The left hand swings from a low bass note to a chord on every bar while '
        'the melody floats above. Use the pedal: one press per bar.',
        stars=3,
        key='D major',
        bpm=72,
        meter=(3, 4),
        ly='satie-gymnopedie-1.ly',
        lh_chord_beat=(1.0, 3),
        cut=39 * 3,
        hold_to=39 * 3,
        phrases=[('Rocking chords', 1, 4), ('The tune', 5, 12), ('The tune, falling', 13, 21), ('Second phrase', 22, 31),
                 ('Close', 32, 39)],
        source={'name': 'Mutopia Project: gymnopedie_1', 'typesetter': 'Evin Robertson', 'edition': 'Rouart, Lerolle et Cie',
                'licence': 'Public domain', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='clementi-sonatina-36-1',
        title='Sonatina in C, first movement',
        composer='Muzio Clementi',
        credit='Sonatina Op. 36 No. 1 (1797), Allegro. Notes: Mutopia Project, typeset by Brian D. Rude, public domain. '
        'Written in cut time, counted here in four quarters.',
        description='The sonatina every piano student meets: a theme built on the C major chord, scales that run to G '
        'major, and the theme again at home. Sonata form in miniature.',
        stars=3,
        key='C major',
        bpm=132,
        meter=(4, 4),
        written=(2, 2),
        ly='clementi-sonatina-36-1.ly',
        phrases=[('Theme', 1, 4), ('Theme again', 5, 8), ('Towards G', 9, 15), ('Middle section', 16, 23),
                 ('Theme returns', 24, 27), ('Towards home', 28, 33), ('Close', 34, 38)],
        source={'name': 'Mutopia Project: sonatina-1 (Op. 36 No. 1)', 'typesetter': 'Brian D. Rude', 'edition': 'Not stated',
                'licence': 'Public domain', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='mozart-k545-1',
        title='Sonata in C, K. 545, exposition',
        composer='Wolfgang Amadeus Mozart',
        credit='Piano Sonata No. 16, K. 545 (1788), first movement, bars 1 to 28. Notes: Mutopia Project, typeset by '
        'Alejandro Sierra, CC BY-SA 3.0, and this note data is shared under the same licence. Trills are left to the player.',
        description='Mozart\'s "easy" sonata: a singing tune over an Alberti bass (the broken chord low, high, middle, high), '
        'then scales in both hands and a second theme in G.',
        stars=4,
        key='C major',
        bpm=120,
        meter=(4, 4),
        ly='mozart-k545-1.ly',
        cut=28 * 4,
        hold_to=28 * 4,
        phrases=[('First theme', 1, 4), ('Scales', 5, 8), ('Scales in sequence', 9, 13), ('Second theme, in G', 14, 17),
                 ('Closing theme', 18, 21), ('Closing, with trills', 22, 25), ('Codetta', 26, 28)],
        source={'name': 'Mutopia Project: K545-1', 'typesetter': 'Alejandro Sierra', 'edition': 'Breitkopf & Härtel',
                'licence': 'CC BY-SA 3.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='burgmuller-arabesque',
        title='Arabesque',
        composer='Friedrich Burgmüller',
        credit='25 Easy and Progressive Studies, Op. 100 No. 2 (1851). Notes: Mutopia Project, typeset by Bas Wassink from the Litolff edition, public domain.',
        description='A study in quick, light fingers: five-note runs in the right hand over crisp left-hand chords, then '
        'the left hand takes the run. Play it short and bright.',
        stars=3,
        key='A minor',
        bpm=120,
        meter=(2, 4),
        ly='burgmuller-arabesque.ly',
        phrases=[('Introduction', 1, 2), ('Theme', 3, 6), ('Theme, answered', 7, 10), ('Middle', 11, 18),
                 ('Theme returns', 19, 26), ('Coda', 27, 32)],
        source={'name': 'Mutopia Project: 25EF-02', 'typesetter': 'Bas Wassink', 'edition': 'Collection Litolff',
                'licence': 'Public domain', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='joplin-maple-leaf',
        title='Maple Leaf Rag',
        composer='Scott Joplin',
        category='jazz',
        credit='Maple Leaf Rag (1899), the A strain with its repeat. Notes: Mutopia Project, typeset by Chris Sawer from '
        'the original edition, public domain.',
        description='The rag that made ragtime: a left hand that strides from bass note to chord while the right hand '
        'pushes the beat with syncopation. Not fast.',
        stars=4,
        key='A-flat major',
        bpm=96,
        meter=(2, 4),
        ly='joplin-maple-leaf.ly',
        partial=0.5,
        cut=0.5 + 32 * 2,
        hold_to=0.5 + 32 * 2,
        phrase_pickup=True,
        phrases=[('A strain', 1, 4), ('A strain, continued', 5, 8), ('A strain, third phrase', 9, 12), ('First ending', 13, 16),
                 ('A strain again', 17, 20), ('Continued', 21, 24), ('Third phrase', 25, 28), ('Second ending', 29, 32)],
        source={'name': 'Mutopia Project: maple', 'typesetter': 'Chris Sawer', 'edition': 'Original edition, 1899',
                'licence': 'Public domain', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='rach-prelude-3-2',
        title='Prelude in C-sharp minor',
        composer='Sergei Rachmaninoff',
        credit='Op. 3 No. 2 (1892), complete. Notes: Mutopia Project, typeset by Petro Kostandy, CC BY-SA 4.0, and this '
        'note data is shared under the same licence. Octave doublings below C2 are left out (the upper octave stays); the '
        'notes below a 61-key keyboard sound where they are written.',
        description='The bells: three chords, ff, that open the most famous prelude ever written for the piano. Then quiet '
        'chords over a held bass, a storm of triplets (Agitato) and the bells again on four staves, fff. Learn the opening '
        'first, then one section at a time.',
        stars=5,
        key='C-sharp minor',
        bpm=60,
        meter=(4, 4),
        ly='rach-prelude-3-2.ly',
        partial=2.0,
        tempo_map=True,
        phrases=[('The bells', 1, 1), ('Chorale', 2, 5), ('Chorale, the inner voice', 6, 9), ('Chorale returns', 10, 13),
                 ('Agitato', 14, 17), ('Agitato, again', 18, 21), ('Rising', 22, 26), ('Agitato, ff', 27, 30),
                 ('Agitato, ff again', 31, 34), ('Cascade', 35, 38), ('Cascade, falling', 39, 42), ('The summit', 43, 44),
                 ('The bells, fff', 45, 48), ('The bells, fff again', 49, 52), ('Dying away', 53, 54), ('Coda', 55, 61)],
        source={'name': 'Mutopia Project: rach-prelude-op3-no2', 'typesetter': 'Petro Kostandy', 'edition': 'Not stated',
                'licence': 'CC BY-SA 4.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='fur-elise-full',
        title='Für Elise, complete',
        composer='Ludwig van Beethoven',
        credit='Bagatelle in A minor, WoO 59 (1810). Notes: Mutopia Project, typeset by Stelios Samelis from Breitkopf & Härtel, 1888, CC0 1.0.',
        description='The whole bagatelle: the theme you know, a sunny page in F major with running notes, and the dark middle over a drumming bass. Learn the theme first; it comes back five times.',
        stars=4,
        key='A minor',
        bpm=66,
        meter=(3, 8),
        ly='beethoven-fur-elise.ly',
        partial=0.5,
        phrase_pickup=True,
        phrases=[('Theme', 1, 8), ('Second idea', 9, 15), ('Theme returns', 16, 23), ('F major', 24, 31), ('Running notes', 32, 39), ('Theme again', 40, 46), ('Second idea', 47, 53), ('Theme again', 54, 60), ('Drumming bass', 61, 68), ('Back to A minor', 69, 77), ('Down the chromatic scale', 78, 83), ('Theme, last time', 84, 90), ('Second idea', 91, 97), ('Close', 98, 104)],
        source={'name': 'Mutopia Project: fur_Elise_WoO59', 'typesetter': 'Stelios Samelis', 'edition': 'Breitkopf & Härtel, 1888',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='bach-prelude-c-full',
        title='Prelude in C, complete',
        composer='Johann Sebastian Bach',
        credit='The Well-Tempered Clavier, Book 1, BWV 846 (1722). Notes: Mutopia Project, typeset by Tobias Erbsland from an unnamed edition, CC0 1.0.',
        description='All 35 bars. One broken chord a bar, the same shape in the hands throughout, and one of the great journeys in harmony: out to G, down an octave, and home over a held bass.',
        stars=3,
        key='C major',
        bpm=66,
        meter=(4, 4),
        ly='bach-prelude-c.ly',
        phrases=[('Setting out', 1, 4), ('Leaning on G', 5, 8), ('Cadence in G', 9, 11), ('Passing chords', 12, 15), ('Home, an octave down', 16, 19), ('Towards the dominant', 20, 23), ('Over a held G', 24, 27), ('The bass stays', 28, 31), ('Last bars', 32, 35)],
        source={'name': 'Mutopia Project: wtk1-prelude1', 'typesetter': 'Tobias Erbsland', 'edition': 'an unnamed edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='bach-minuet-gm',
        title='Minuet in G minor',
        composer='Christian Petzold (long attributed to J. S. Bach)',
        credit='BWV Anh. 115, from the 1725 Notebook for Anna Magdalena Bach. Notes: Mutopia Project, typeset by Allen Garvin from the Bach-Gesellschaft edition, CC0 1.0.',
        description='The quiet twin of the famous Minuet in G. The tune falls by step and sighs; let the last note of each pair be the softer one.',
        stars=2,
        key='G minor',
        bpm=104,
        meter=(3, 4),
        ly='bach-minuet-gm.ly',
        phrases=[('Falling theme', 1, 4), ('Answer', 5, 8), ('Theme again', 9, 12), ('To B flat', 13, 16), ('Second half', 17, 20), ('In B flat', 21, 24), ('Climbing back', 25, 28), ('Close', 29, 32)],
        source={'name': 'Mutopia Project: anna-magdalena-05', 'typesetter': 'Allen Garvin', 'edition': 'the Bach-Gesellschaft edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='bach-musette',
        title='Musette in D',
        composer='Johann Sebastian Bach',
        credit='BWV Anh. 126, from the Notebook for Anna Magdalena Bach. Notes: Mutopia Project, typeset by Allen Garvin from the Bach-Gesellschaft edition, CC0 1.0.',
        description='A bagpipe for the keyboard: the left hand drones in octaves while the right hand dances. In the middle the hands play in octaves, off the beat.',
        stars=2,
        key='D major',
        bpm=84,
        meter=(2, 4),
        ly='bach-musette.ly',
        phrases=[('Drone and tune', 1, 4), ('Tune again', 5, 8), ('The leap', 9, 12), ('Off the beat', 13, 16), ('Closing leaps', 17, 20)],
        source={'name': 'Mutopia Project: anna-magdalena-22', 'typesetter': 'Allen Garvin', 'edition': 'the Bach-Gesellschaft edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='bach-prelude-939',
        title='Little Prelude in C',
        composer='Johann Sebastian Bach',
        credit='BWV 939, one of the little preludes for beginners. Notes: Mutopia Project, typeset by Hajo Dezelski from the Bach-Gesellschaft edition, CC BY-SA 4.0, and this note data is shared under the same licence.',
        description='Sixteen bars that Bach used for teaching. Broken chords over a held bass, then the hands swap jobs.',
        stars=2,
        key='C major',
        bpm=76,
        meter=(4, 4),
        ly='bach-prelude-939.ly',
        phrases=[('Over a held C', 1, 4), ('The left hand answers', 5, 8), ('Towards G', 9, 12), ('Home', 13, 16)],
        source={'name': 'Mutopia Project: bwv-939', 'typesetter': 'Hajo Dezelski', 'edition': 'the Bach-Gesellschaft edition',
                'licence': 'CC BY-SA 4.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='bach-invention-8',
        title='Invention No. 8 in F',
        composer='Johann Sebastian Bach',
        credit='BWV 779 (1723). Notes: Mutopia Project, typeset by Allen Garvin from the Bach-Gesellschaft edition, CC0 1.0.',
        description='A chase. The left hand copies the right one bar later, and the two run down the scale after each other. Slow and even first; the speed comes by itself.',
        stars=4,
        key='F major',
        bpm=84,
        meter=(3, 4),
        ly='bach-invention-8.ly',
        phrases=[('The chase', 1, 4), ('Sequence', 5, 8), ('Cadence in C', 9, 11), ('Left hand leads', 12, 15), ('Through G minor', 16, 20), ('Falling sequence', 21, 25), ('The chase returns', 26, 29), ('Close', 30, 34)],
        source={'name': 'Mutopia Project: bach-invention-08', 'typesetter': 'Allen Garvin', 'edition': 'the Bach-Gesellschaft edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='bach-invention-13',
        title='Invention No. 13 in A minor',
        composer='Johann Sebastian Bach',
        credit='BWV 784 (1723). Notes: Mutopia Project, typeset by Allen Garvin from the Bach-Gesellschaft edition, CC0 1.0.',
        description='Broken chords passed from hand to hand without a gap. Practise each hand alone until the hand-over is silent.',
        stars=4,
        key='A minor',
        bpm=72,
        meter=(4, 4),
        ly='bach-invention-13.ly',
        phrases=[('Subject', 1, 2), ('Sequence', 3, 5), ('In C major', 6, 8), ('Long sequence', 9, 13), ('Falling', 14, 17), ('Towards home', 18, 21), ('Last statement', 22, 25)],
        source={'name': 'Mutopia Project: bach-invention-13', 'typesetter': 'Allen Garvin', 'edition': 'the Bach-Gesellschaft edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='mozart-minuet-k2',
        title='Minuet in F, K. 2',
        composer='Wolfgang Amadeus Mozart',
        credit='K. 2 (January 1762). Notes: Mutopia Project, typeset by Nicolas Morant from Breitkopf & Härtel, 1877 to 1910, CC0 1.0.',
        description='Mozart was five, nearly six, when he wrote this. One rhythm all the way through, and a surprise chord just before the end.',
        stars=1,
        key='F major',
        bpm=100,
        meter=(3, 4),
        ly='mozart-minuet-k2.ly',
        phrases=[('Theme', 1, 4), ('To the half close', 5, 8), ('Sequence', 9, 12), ('Sequence, lower', 13, 16), ('Theme returns', 17, 20), ('Close', 21, 24)],
        source={'name': 'Mutopia Project: menuet_k2', 'typesetter': 'Nicolas Morant', 'edition': 'Breitkopf & Härtel, 1877 to 1910',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='mozart-alla-turca',
        title='Rondo alla Turca',
        composer='Wolfgang Amadeus Mozart',
        credit='Piano Sonata No. 11, K. 331 (1783), third movement. Notes: Mutopia Project, typeset by Rune Zedeler and Chris Sawer from an edition on IMSLP, CC0 1.0.',
        description='The Turkish March. Mozart copies the drums and cymbals of an Ottoman mehter band: listen for them in the left hand each time the march turns to A major.',
        stars=5,
        key='A minor',
        bpm=116,
        meter=(2, 4),
        ly='mozart-alla-turca/KV331_3_RondoAllaTurca.ly',
        partial=1.0,
        phrase_pickup=True,
        phrases=[('Theme', 1, 8), ('Middle', 9, 16), ('Theme returns', 17, 24), ('The march', 25, 32), ('Running sixteenths', 33, 40), ('Sixteenths again', 41, 48), ('Sixteenths, close', 49, 56), ('The march', 57, 64), ('Theme', 65, 72), ('Middle', 73, 80), ('Theme returns', 81, 88), ('The march, broken octaves', 89, 96), ('Coda', 97, 104), ('Coda, quieter', 105, 112), ('Coda again', 113, 120), ('Last bars', 121, 127)],
        source={'name': 'Mutopia Project: KV331_3_RondoAllaTurca', 'typesetter': 'Rune Zedeler and Chris Sawer', 'edition': 'an edition on IMSLP',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='beethoven-moonlight-1',
        title='Moonlight Sonata, first movement',
        composer='Ludwig van Beethoven',
        credit='Piano Sonata No. 14, Op. 27 No. 2 (1801), Adagio sostenuto. Notes: Mutopia Project, typeset by Stewart Holmes from Berners, 1908, CC BY-SA 2.5, and this note data is shared under the same licence.',
        description='Three quiet notes, over and over, with a bell-like tune above and long octaves below. Beethoven asks for it very softly and with the pedal. The hard part is how little you should do.',
        stars=4,
        key='C-sharp minor',
        bpm=54,
        meter=(4, 4),
        ly='beethoven-moonlight-1.ly',
        written=(2, 2),
        phrases=[('Rocking triplets', 1, 4), ('The dotted call', 5, 9), ('Darker', 10, 14), ('Leaning notes', 15, 22), ('Towards the dominant', 23, 27), ('Low bell', 28, 31), ('Rising arpeggios', 32, 37), ('Falling back', 38, 41), ('The call returns', 42, 45), ('In E major', 46, 50), ('Leaning notes', 51, 59), ('Coda', 60, 65), ('Last bars', 66, 69)],
        source={'name': 'Mutopia Project: moonlight', 'typesetter': 'Stewart Holmes', 'edition': 'Berners, 1908',
                'licence': 'CC BY-SA 2.5', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='beethoven-pathetique-2',
        title='Pathétique, slow movement',
        composer='Ludwig van Beethoven',
        credit='Piano Sonata No. 8, Op. 13 (1798), Adagio cantabile. Notes: Mutopia Project, typeset by Chris Sawer from Berners, 1908, and Peters, 1910, CC0 1.0.',
        description='One of the great slow tunes. The right hand sings with its outer fingers and murmurs with the inner ones, so the song has to be louder than everything under it.',
        stars=4,
        key='A-flat major',
        bpm=36,
        meter=(2, 4),
        ly='beethoven-pathetique-2.ly',
        phrases=[('Song', 1, 8), ('Song, an octave up', 9, 16), ('First episode', 17, 22), ('To E flat', 23, 28), ('Song', 29, 36), ('A flat minor', 37, 43), ('Storm in E major', 44, 50), ('Song in triplets', 51, 58), ('An octave up', 59, 66), ('Coda', 67, 73)],
        source={'name': 'Mutopia Project: pathetique-2', 'typesetter': 'Chris Sawer', 'edition': 'Berners, 1908, and Peters, 1910',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='beethoven-op49-2-2',
        title='Tempo di Menuetto',
        composer='Ludwig van Beethoven',
        credit='Piano Sonata No. 20, Op. 49 No. 2 (1796), second movement. Notes: Mutopia Project, typeset by Stelios Samelis from Breitkopf & Härtel, 1862 to 1865, CC0 1.0.',
        description='From one of Beethoven\'s two "easy sonatas". A dotted minuet that keeps coming home, with an episode in C major in between.',
        stars=3,
        key='G major',
        bpm=126,
        meter=(3, 4),
        ly='beethoven-op49-2-2.ly',
        phrases=[('Minuet', 1, 8), ('Middle and return', 9, 20), ('In D major', 21, 28), ('Swinging along', 29, 36), ('The way back', 37, 47), ('Minuet', 48, 55), ('Middle and return', 56, 67), ('C major', 68, 75), ('C major again', 76, 81), ('The way back', 82, 87), ('Minuet', 88, 95), ('Middle and return', 96, 107), ('Coda', 108, 113), ('Close', 114, 120)],
        source={'name': 'Mutopia Project: LVB_Sonate_49no2_2', 'typesetter': 'Stelios Samelis', 'edition': 'Breitkopf & Härtel, 1862 to 1865',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='burgmuller-candeur',
        title='Candour',
        composer='Friedrich Burgmüller',
        credit='25 Easy and Progressive Studies, Op. 100 No. 1 (1851). Notes: Mutopia Project, typeset by Bas Wassink from Collection Litolff, CC0 1.0.',
        description='The first of the famous studies. Even eighth notes in the right hand, simple chords in the left. Make the line smooth before you make it quick.',
        stars=2,
        key='C major',
        bpm=120,
        meter=(4, 4),
        ly='burgmuller-candeur.ly',
        phrases=[('Even eighths', 1, 4), ('Half close', 5, 8), ('Middle', 9, 12), ('Climbing', 13, 16), ('Coda', 17, 23)],
        source={'name': 'Mutopia Project: 25EF-01', 'typesetter': 'Bas Wassink', 'edition': 'Collection Litolff',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='burgmuller-innocence',
        title='Innocence',
        composer='Friedrich Burgmüller',
        credit='25 Easy and Progressive Studies, Op. 100 No. 5 (1851). Notes: Mutopia Project, typeset by Bas Wassink from Collection Litolff, CC0 1.0.',
        description='Scales that fall like a sigh and little steps that climb to the top of the keyboard. A light hand and a loose wrist.',
        stars=2,
        key='F major',
        bpm=92,
        meter=(3, 4),
        ly='burgmuller-innocence.ly',
        phrases=[('Falling scales', 1, 4), ('Answer', 5, 8), ('Little steps', 9, 12), ('Up to the top', 13, 17)],
        source={'name': 'Mutopia Project: 25EF-05', 'typesetter': 'Bas Wassink', 'edition': 'Collection Litolff',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='burgmuller-ballade',
        title='Ballade',
        composer='Friedrich Burgmüller',
        credit='25 Easy and Progressive Studies, Op. 100 No. 15 (1851). Notes: Mutopia Project, typeset by Bas Wassink from Collection Litolff, CC0 1.0.',
        description='A ghost story. The left hand mutters under short, soft chords; the middle turns to C major and sings; then the ghost is back.',
        stars=3,
        key='C minor',
        bpm=104,
        meter=(3, 8),
        ly='burgmuller-ballade.ly',
        phrases=[('Soft chords', 1, 2), ('Muttering bass', 3, 10), ('Muttering again', 11, 18), ('Storm', 19, 30), ('C major song', 31, 38), ('The song goes on', 39, 45), ('Second verse', 46, 57), ('The bass returns', 58, 66), ('Muttering again', 67, 74), ('Storm', 75, 86), ('Coda', 87, 96)],
        source={'name': 'Mutopia Project: 25EF-15', 'typesetter': 'Bas Wassink', 'edition': 'Collection Litolff',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='schumann-soldiers-march',
        title="Soldiers' March",
        composer='Robert Schumann',
        credit='Album for the Young, Op. 68 No. 2 (1848). Notes: Mutopia Project, typeset by Philippe Hézaine from Peters, CC BY-SA 4.0, and this note data is shared under the same licence.',
        description='Crisp and strict. Both hands play the same rhythm, so it is a good test of landing together.',
        stars=1,
        key='G major',
        bpm=112,
        meter=(2, 4),
        ly='schumann-soldiers-march.ly',
        phrases=[('March', 1, 8), ('March again', 9, 16), ('Second step', 17, 24), ('March returns', 25, 32), ('Second step', 33, 40), ('March returns', 41, 48)],
        source={'name': 'Mutopia Project: schumann-op68-02-marche-militaire', 'typesetter': 'Philippe Hézaine', 'edition': 'Peters',
                'licence': 'CC BY-SA 4.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='schumann-wild-rider',
        title='The Wild Rider',
        composer='Robert Schumann',
        credit='Album for the Young, Op. 68 No. 8 (1848). Notes: Mutopia Project, typeset by Philippe Hézaine from Peters, CC BY-SA 4.0, and this note data is shared under the same licence.',
        description='A child on a hobby horse, galloping round the room. The right hand rides first, then the left takes the reins.',
        stars=2,
        key='A minor',
        bpm=138,
        meter=(6, 8),
        ly='schumann-wild-rider.ly',
        partial=0.5,
        phrase_pickup=True,
        phrases=[('The gallop', 1, 8), ('Gallop again', 9, 16), ('Left hand rides', 17, 24), ('Gallop returns', 25, 32)],
        source={'name': 'Mutopia Project: schumann-op68-08-cavalier-sauvage', 'typesetter': 'Philippe Hézaine', 'edition': 'Peters',
                'licence': 'CC BY-SA 4.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='schumann-foreign-lands',
        title='Of Foreign Lands and Peoples',
        composer='Robert Schumann',
        credit='Scenes from Childhood, Op. 15 No. 1 (1838). Notes: Mutopia Project, typeset by Ying-Chun Liu from Leichte Stücke, 1900, CC0 1.0.',
        description='A gentle tune with triplets running underneath, shared between the thumbs of both hands. The tune should float; the triplets should not be noticed.',
        stars=3,
        key='G major',
        bpm=56,
        meter=(2, 4),
        ly='schumann-foreign-lands.ly',
        tuplets=True,
        phrases=[('Melody', 1, 8), ('Middle', 9, 14), ('Melody returns', 15, 22)],
        source={'name': 'Mutopia Project: SchumannOp15No01', 'typesetter': 'Ying-Chun Liu', 'edition': 'Leichte Stücke, 1900',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='schumann-traumerei',
        title='Träumerei',
        composer='Robert Schumann',
        credit='Scenes from Childhood, Op. 15 No. 7 (1838). Notes: Mutopia Project, typeset by Ying-Chun Liu from Leichte Stücke, 1900, CC0 1.0.',
        description='Dreaming. The same climb begins each phrase and each time it reaches somewhere new. Four voices in two hands, and time to breathe at the top.',
        stars=4,
        key='F major',
        bpm=58,
        meter=(4, 4),
        ly='schumann-traumerei.ly',
        partial=1.0,
        phrase_pickup=True,
        phrases=[('The climb', 1, 4), ('Higher', 5, 8), ('In B flat', 9, 12), ('In D minor', 13, 16), ('The climb returns', 17, 20), ('The highest point', 21, 24)],
        source={'name': 'Mutopia Project: SchumannOp15No07', 'typesetter': 'Ying-Chun Liu', 'edition': 'Leichte Stücke, 1900',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='tchaikovsky-old-french',
        title='Old French Song',
        composer='Pyotr Ilyich Tchaikovsky',
        credit='Album for the Young, Op. 39 No. 16 (1878). Notes: Mutopia Project, typeset by David McNamara from Schirmer, 1904, CC0 1.0.',
        description="An old melody in G minor over a slow second voice. Hold the left hand's long notes while the tune moves.",
        stars=2,
        key='G minor',
        bpm=66,
        meter=(2, 4),
        ly='tchaikovsky-old-french.ly',
        phrases=[('Song', 1, 8), ('Song again', 9, 16), ('Middle', 17, 24), ('Song returns', 25, 32)],
        source={'name': 'Mutopia Project: 16OldFrenchSong', 'typesetter': 'David McNamara', 'edition': 'Schirmer, 1904',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='tchaikovsky-wooden-soldiers',
        title='March of the Wooden Soldiers',
        composer='Pyotr Ilyich Tchaikovsky',
        credit='Album for the Young, Op. 39 No. 5 (1878). Notes: Mutopia Project, typeset by an anonymous typesetter from Schirmer, 1904, CC0 1.0.',
        description='Toy soldiers, so the march is tiny: soft, exact and short. The dotted rhythm must never turn lazy.',
        stars=3,
        key='D major',
        bpm=132,
        meter=(2, 4),
        ly='tchaikovsky-wooden-soldiers.ly',
        phrases=[('March', 1, 8), ('March again', 9, 16), ('In the shadows', 17, 24), ('Shadows again', 25, 32), ('March returns', 33, 40), ('Last march', 41, 48)],
        source={'name': 'Mutopia Project: 05MarchOfTheWoodenSoldiers', 'typesetter': 'an anonymous typesetter', 'edition': 'Schirmer, 1904',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='tchaikovsky-morning-prayer',
        title='Morning Prayer',
        composer='Pyotr Ilyich Tchaikovsky',
        credit='Album for the Young, Op. 39 No. 1 (1878). Notes: Mutopia Project, typeset by Rem Zolotykh from Schirmer, 1904, CC0 1.0.',
        description='A chorale: four voices moving together, like a small choir. Press every chord down as one, and let the top voice lead.',
        stars=2,
        key='G major',
        bpm=62,
        meter=(3, 4),
        ly='tchaikovsky-morning-prayer.ly',
        phrases=[('First line', 1, 4), ('Second line', 5, 8), ('Rising', 9, 12), ('The turn', 13, 16), ('Over a held G', 17, 20), ('Amen', 21, 24)],
        source={'name': 'Mutopia Project: 01MorningPrayer', 'typesetter': 'Rem Zolotykh', 'edition': 'Schirmer, 1904',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='satie-gnossienne-1',
        title='Gnossienne No. 1',
        composer='Erik Satie',
        credit='Gnossiennes, No. 1 (1890). Written without bar lines, counted here in four. Notes: Mutopia Project, typeset by Knute Snortum from Éditions Salabert, 1913, CC BY-SA 4.0, and this note data is shared under the same licence.',
        description='Satie leaves out the bar lines and writes advice instead: "question yourself", "on the tip of the tongue". The left hand never changes its step; the right hand wanders over it.',
        stars=3,
        key='F minor',
        bpm=76,
        meter=(4, 4),
        ly='satie-gnossienne-1.ly',
        phrases=[('Question', 1, 9), ('Question again', 10, 17), ('Answer', 18, 26), ('Lament', 27, 32), ('Lament again', 33, 37), ('Answer', 38, 46), ('Question', 47, 54), ('Answer', 55, 62), ('Lament', 63, 68), ('Lament again', 69, 73), ('Answer', 74, 82)],
        source={'name': 'Mutopia Project: no_1', 'typesetter': 'Knute Snortum', 'edition': 'Éditions Salabert, 1913',
                'licence': 'CC BY-SA 4.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='satie-gymnopedie-3',
        title='Gymnopédie No. 3',
        composer='Erik Satie',
        credit='Gymnopédies (1888), No. 3. The chord on the second beat is written on the upper staff and played by the left hand. Notes: Mutopia Project, typeset by Evin Robertson from a Dover edition, CC0 1.0.',
        description='Slow and solemn. The same rocking left hand as the first Gymnopédie under a cooler, older-sounding tune.',
        stars=3,
        key='A minor',
        bpm=72,
        meter=(3, 4),
        ly='satie-gymnopedie-3.ly',
        lh_chord_beat=(1.0, 3),
        phrases=[('Rocking chords', 1, 4), ('The tune', 5, 12), ('Falling', 13, 20), ('Second idea', 21, 28), ('The tune returns', 29, 36), ('Turning', 37, 44), ('Falling again', 45, 52), ('Close', 53, 60)],
        source={'name': 'Mutopia Project: gymnopedie_3', 'typesetter': 'Evin Robertson', 'edition': 'a Dover edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='chopin-prelude-6',
        title='Prelude in B minor',
        composer='Frédéric Chopin',
        credit='Op. 28 No. 6 (1839). Notes: Mutopia Project, typeset by Magnus Lewis-Smith from Edition Peters, CC0 1.0.',
        description="The melody is in the left hand, like a cello, and the right hand taps soft repeated chords. It was played at Chopin's funeral.",
        stars=3,
        key='B minor',
        bpm=50,
        meter=(3, 4),
        ly='chopin-prelude-6/chopin_prelude_op28_no6.ly',
        phrases=[('The cello', 1, 4), ('The cello answers', 5, 8), ('Again, to C major', 9, 14), ('Falling back', 15, 18), ('Once more', 19, 22), ('Fading', 23, 26)],
        source={'name': 'Mutopia Project: Chop-28-6', 'typesetter': 'Magnus Lewis-Smith', 'edition': 'Edition Peters',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='chopin-prelude-15',
        title='Raindrop Prelude',
        composer='Frédéric Chopin',
        credit='Op. 28 No. 15 in D-flat major (1839). Notes: Mutopia Project, typeset by Magnus Lewis-Smith from Edition Peters, CC0 1.0.',
        description='One note, A flat, falls through the whole piece like rain. In the middle it becomes G sharp and the sky goes dark; then the song comes back.',
        stars=4,
        key='D-flat major',
        bpm=72,
        meter=(4, 4),
        ly='chopin-prelude-15/chopin_prelude_op28_no15.ly',
        phrases=[('Song', 1, 8), ('In between', 9, 19), ('Song', 20, 27), ('The dark bell', 28, 35), ('Rising', 36, 43), ('The bell again', 44, 51), ('Rising again', 52, 59), ('Quieter', 60, 67), ('The way home', 68, 75), ('Song returns', 76, 83), ('Last drops', 84, 89)],
        source={'name': 'Mutopia Project: Chop-28-15', 'typesetter': 'Magnus Lewis-Smith', 'edition': 'Edition Peters',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='chopin-prelude-20',
        title='Prelude in C minor',
        composer='Frédéric Chopin',
        credit='Op. 28 No. 20 (1839). Notes: Mutopia Project, typeset by Magnus Lewis-Smith from Edition Peters, CC0 1.0.',
        description='Thirteen bars of chords, first very loud, then soft, then softer still. A study in weight: every chord down at once, the top note a little stronger.',
        stars=3,
        key='C minor',
        bpm=46,
        meter=(4, 4),
        ly='chopin-prelude-20.ly',
        phrases=[('Loud', 1, 4), ('Soft', 5, 8), ('Softer still', 9, 13)],
        source={'name': 'Mutopia Project: Chop-28-20', 'typesetter': 'Magnus Lewis-Smith', 'edition': 'Edition Peters',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='brahms-waltz-15',
        title='Waltz in A-flat',
        composer='Johannes Brahms',
        credit='Op. 39 No. 15 (1865). Notes: Mutopia Project, typeset by Brian D. Rude from the Joseffy edition, CC0 1.0.',
        description='The most loved of the sixteen waltzes. The left hand leaps from bass to chord while the right hand rocks through its two voices.',
        stars=4,
        key='A-flat major',
        bpm=108,
        meter=(3, 4),
        ly='brahms-waltz-15.ly',
        phrases=[('Waltz', 1, 8), ('Waltz again', 9, 16), ('Second half', 17, 22), ('Waltz returns', 23, 30), ('Second half again', 31, 36), ('Waltz, richer', 37, 44)],
        source={'name': 'Mutopia Project: waltz-op39-15', 'typesetter': 'Brian D. Rude', 'edition': 'the Joseffy edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='schubert-moment-3',
        title='Moment musical No. 3',
        composer='Franz Schubert',
        credit='D. 780 No. 3 in F minor (1823). Notes: Mutopia Project, typeset by Claude Chaudron from Sauer & Leidesdorf, 1827, CC0 1.0.',
        description='A soft left-hand vamp, bass and chord, bass and chord, under a tune with a Hungarian accent. Light as a dance in socks.',
        stars=3,
        key='F minor',
        bpm=88,
        meter=(2, 4),
        ly='schubert-moment-3.ly',
        phrases=[('Vamp and tune', 1, 10), ('Tune again', 11, 18), ('A flat major', 19, 26), ('A flat again', 27, 34), ('Middle', 35, 42), ('Middle again', 43, 50), ('Tune returns', 51, 57), ('Turning to F major', 58, 65), ('Fading', 66, 78)],
        source={'name': 'Mutopia Project: MomentsNo3', 'typesetter': 'Claude Chaudron', 'edition': 'Sauer & Leidesdorf, 1827',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='liszt-consolation-3',
        title='Consolation No. 3',
        composer='Franz Liszt',
        credit='Consolations, S. 172 No. 3 (1850). Notes: Mutopia Project, typeset by Ryan Prince from Breitkopf & Härtel, 1850, CC BY 4.0.',
        description='A nocturne in all but name. Rippling triplets in the left hand, a song on top that takes its time. Pedal on every change of harmony.',
        stars=5,
        key='D-flat major',
        bpm=60,
        meter=(4, 4),
        ly='liszt-consolation-3.ly',
        phrases=[('Rippling bass', 1, 2), ('Song', 3, 10), ('The song goes on', 11, 18), ('An octave higher', 19, 27), ('Middle', 28, 35), ('The climb', 36, 43), ('Pause', 44, 47), ('Song returns', 48, 53), ('Coda', 54, 61)],
        source={'name': 'Mutopia Project: liszt-consolation-no3', 'typesetter': 'Ryan Prince', 'edition': 'Breitkopf & Härtel, 1850',
                'licence': 'CC BY 4.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='debussy-clair-de-lune',
        title='Clair de lune',
        composer='Claude Debussy',
        credit="Suite bergamasque, third movement (1890, revised 1905). Notes: Mutopia Project, typeset by Keith O'Hara from E. Fromont, 1905, CC0 1.0.",
        description='Moonlight, very expressive, says Debussy. Thirds drift down over almost nothing; the middle fills with arpeggios; then it is quiet again. Do not count aloud: let the bar float.',
        stars=5,
        key='D-flat major',
        bpm=72,
        meter=(9, 8),
        ly='debussy-clair-de-lune.ly',
        phrases=[('Moonlight', 1, 8), ('Second wave', 9, 14), ('Slow chords', 15, 18), ('Swelling', 19, 26), ('Moving on', 27, 30), ('Arpeggios', 31, 36), ('The height', 37, 42), ('Calming', 43, 50), ('Moonlight returns', 51, 58), ('Slow chords, low', 59, 65), ('Last ripples', 66, 72)],
        source={'name': 'Mutopia Project: debussy_Ste_Bergamesq_Clair', 'typesetter': "Keith O'Hara", 'edition': 'E. Fromont, 1905',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='joplin-easy-winners',
        title='The Easy Winners',
        composer='Scott Joplin',
        category='jazz',
        credit='A ragtime two-step (1901), complete. Notes: Mutopia Project, typeset by Tom Harke from the original edition, CC0 1.0.',
        description='Four strains, each played twice, with the first one coming home in the middle. The left hand is a steady stride: learn it until you can talk over it.',
        stars=5,
        key='A-flat major',
        bpm=88,
        meter=(2, 4),
        ly='joplin-easy-winners.ly',
        phrases=[('Introduction', 1, 4), ('First strain', 5, 12), ('First strain, answer', 13, 20), ('First strain again', 21, 28), ('Second ending', 29, 36), ('Second strain', 37, 44), ('Second strain, answer', 45, 52), ('Second strain again', 53, 60), ('Second ending', 61, 68), ('First strain', 69, 76), ('First strain, close', 77, 84), ('Turn to D flat', 85, 88), ('Third strain', 89, 96), ('Third strain, answer', 97, 104), ('Third strain again', 105, 112), ('Second ending', 113, 120), ('Last strain', 121, 128), ('Last strain, answer', 129, 136), ('Last strain again', 137, 144), ('Finish', 145, 152)],
        source={'name': 'Mutopia Project: winners', 'typesetter': 'Tom Harke', 'edition': 'the original edition',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
    Piece(
        id='joplin-pineapple',
        title='Pine Apple Rag',
        composer='Scott Joplin',
        category='jazz',
        credit='A ragtime two-step (1908), complete. Notes: Mutopia Project, typeset by Coyau from Seminary Music, 1908, CC0 1.0.',
        description='Joplin in high spirits. Bright chords in the right hand, off the beat, over the usual stride. The third strain turns bluesy.',
        stars=5,
        key='B-flat major',
        bpm=92,
        meter=(2, 4),
        ly='joplin-pineapple.ly',
        phrases=[('Introduction', 1, 4), ('First strain', 5, 12), ('First strain, answer', 13, 20), ('First strain again', 21, 28), ('Second ending', 29, 36), ('Second strain', 37, 44), ('Second strain, answer', 45, 52), ('Second strain again', 53, 60), ('Second ending', 61, 68), ('First strain', 69, 76), ('First strain, close', 77, 84), ('Third strain', 85, 92), ('Third strain, answer', 93, 100), ('Third strain again', 101, 108), ('Second ending', 109, 116), ('Last strain', 117, 124), ('Last strain, answer', 125, 132), ('Last strain again', 133, 140), ('Finish', 141, 148)],
        source={'name': 'Mutopia Project: PineappleRag', 'typesetter': 'Coyau', 'edition': 'Seminary Music, 1908',
                'licence': 'CC0 1.0', 'checked': 'Not cross-checked against a second encoding.'},
    ),
]


def render(piece: Piece, tmp: Path) -> Path:
    """Render the piece's MIDI, and with it the slurs and pedal marks (see cadenza-listener.ily) as out.marks."""
    src = SCORES / piece.ly
    work = tmp / piece.id
    if src.parent != SCORES:
        shutil.copytree(src.parent, work)
        main = work / src.name
    else:
        work.mkdir()
        main = work / src.name
        shutil.copy(src, main)
    out = work / 'out'
    shutil.copy(ROOT / 'scripts' / 'cadenza-listener.ily', work)
    wrapper = work / 'cadenza-main.ly'
    wrapper.write_text(f'\\version "2.24.0"\n\\include "cadenza-listener.ily"\n\\include "{main.name}"\n', encoding='utf-8')
    subprocess.run([str(lilypond.executable()), '-dno-print-pages', '--loglevel=ERROR', '-o', str(out), wrapper.name],
                   cwd=work, check=True)
    mids = sorted(work.glob('out*.mid*'))
    if len(mids) != 1:
        raise RuntimeError(f'{piece.id}: expected one MIDI file, got {mids}')
    return mids[0]


TEMPOS: dict[str, list[tuple[float, float]]] = {}


def read_midi(path: Path) -> list[list[tuple[float, int, float, int]]]:
    m = mido.MidiFile(str(path))
    tpq = m.ticks_per_beat
    now = 0
    tempos = []
    for e in m.tracks[0]:
        now += e.time
        if e.type == 'set_tempo':
            tempos.append((now / tpq, round(mido.tempo2bpm(e.tempo), 3)))
    TEMPOS[str(path)] = tempos
    # A score with more than two staves (Rachmaninoff's climax on four): upper staves are the right hand, lower the left.
    named = [(t.name or '').lower() for t in m.tracks[1:]]
    if len([n for n in named if n]) > 2 and all(n.startswith(('up', 'down')) for n in named if n):
        merged: dict[str, list] = {'up': [], 'down': []}
        for t, n in zip(m.tracks[1:], named):
            merged['up' if n.startswith('up') else 'down'].append(t)
        groups = [merged['up'], merged['down']]
    else:
        groups = [[t] for t in m.tracks[1:]]
    tracks = []
    for group in groups:
        notes = []
        for t in group:
            now = 0
            on: dict[int, list[tuple[int, int]]] = {}
            for e in t:
                now += e.time
                if e.type == 'note_on' and e.velocity > 0:
                    on.setdefault(e.note, []).append((now, e.velocity))
                elif e.type in ('note_off', 'note_on') and on.get(e.note):
                    s, v = on[e.note].pop(0)
                    notes.append((s / tpq, e.note, (now - s) / tpq, v))
        tracks.append(sorted(notes))
    tracks = [t for t in tracks if t]  # some sources write an empty track between the staves
    if len(tracks) != 2:
        raise RuntimeError(f'{path}: expected two staves, got {len(tracks)}')
    return tracks


def read_marks(path: Path) -> dict[str, list[tuple[str, float, float]]]:
    """Slurs and pedal spans as (hand, from, to) in source quarters. A mark without its other end is left out."""
    spans: dict[str, list[tuple[str, float, float]]] = {'slur': [], 'pedal': []}
    if not path.exists():
        return spans
    rows = [line.split('\t') for line in path.read_text().splitlines()]
    rows = [(float(m) * 4, 'R' if int(st) == 0 else 'L', 'slur' if k == 'phrase' else k, int(d)) for m, st, k, d in rows]
    if any(m < 0 for m, *_ in rows):  # a pickup counted below zero: MIDI starts at its first note
        first = min(m for m, *_ in rows)
        rows = [(m - first, *r) for m, *r in rows]
    for kind in spans:
        for hand in 'RL':
            start: float | None = None
            # at one moment a mark ends before the next one begins
            for m, h, k, d in sorted((r for r in rows if r[2] == kind and r[1] == hand), key=lambda r: (r[0], -r[3])):
                if d == -1:
                    if start is None:
                        start = m
                elif start is not None and m > start:
                    spans[kind].append((hand, start, m))
                    start = None
    return spans


def on_grid(q: float) -> bool:
    return abs(q * 24 - round(q * 24)) < 0.02


def convert(piece: Piece, tracks: list[list[tuple[float, int, float, int]]], tempos: list[tuple[float, float]] | None = None,
            marks: dict[str, list[tuple[str, float, float]]] | None = None) -> dict:
    notes: list[list] = []  # [srcQ, midi, durQ, vel, hand]
    for hand, track in zip(('R', 'L'), tracks):
        for q, midi, dur, vel in track:
            if not on_grid(q):
                continue  # grace note
            if piece.cut is not None and q >= piece.cut - 1e-6:
                continue
            notes.append([q, midi, dur, vel, hand])

    for at, hand, frm, to, _why in piece.fixes:
        hit = [n for n in notes if abs(n[0] - at) < 1e-6 and n[4] == hand and n[1] == frm]
        if len(hit) != 1:
            raise RuntimeError(f'{piece.id}: fix at {at} {hand} {frm} matched {len(hit)} notes')
        hit[0][1] = to

    if piece.lh_chord_beat is not None:
        off, count = piece.lh_chord_beat
        bar_q_src = piece.meter[0] * 4 / piece.meter[1] * piece.unit
        by_onset: dict[float, list[list]] = {}
        for n in notes:
            if n[4] == 'R':
                by_onset.setdefault(round(n[0], 4), []).append(n)
        for q, group in by_onset.items():
            if len(group) >= count and abs(((q - piece.partial) % bar_q_src) - off) < 1e-4:
                for n in sorted(group, key=lambda x: x[1])[:count]:
                    n[4] = 'L'
    for lo, hi, frm, to, mlo, mhi, _why in piece.moves:
        for n in notes:
            if lo - 1e-6 <= n[0] < hi - 1e-6 and n[4] == frm and mlo <= n[1] <= mhi:
                n[4] = to

    if piece.cut is not None and piece.hold_to is not None:
        for n in notes:
            if n[0] + n[2] > piece.cut - 0.26:
                n[2] = piece.hold_to - n[0]

    # Same pitch, same onset (unison voices): keep the longest.
    best: dict[tuple[float, int], list] = {}
    for n in notes:
        k = (round(n[0], 4), n[1])
        if k not in best or n[2] > best[k][2]:
            best[k] = n
    notes = list(best.values())

    # Sub-C2 octave doublings: drop the lower note when its octave sounds at the same onset in the same hand.
    have = {(round(n[0], 4), n[1], n[4]) for n in notes}
    notes = [n for n in notes if not (n[1] < 36 and (round(n[0], 4), n[1] + 12, n[4]) in have)]

    # A repeated pitch cuts the previous one short, with a small release gap.
    notes.sort(key=lambda n: (n[0], n[1]))
    last: dict[int, list] = {}
    for n in notes:
        p = last.get(n[1])
        if p is not None and p[0] + p[2] > n[0] - 0.02:
            p[2] = max(0.06, n[0] - p[0] - 0.04)
        last[n[1]] = n

    num, den = piece.meter
    bar_q = Fraction(num * 4, den)
    lead = (bar_q - Fraction(piece.partial / piece.unit).limit_denominator(48)) % bar_q if piece.partial else Fraction(0)
    out_notes = []
    for q, midi, dur, vel, hand in notes:
        oq = float(Fraction(q / piece.unit).limit_denominator(96) + lead)
        od = float(Fraction(dur / piece.unit).limit_denominator(96))
        out_notes.append([round(oq, 5), midi, round(od * 0.97, 5), vel, hand])
    out_notes.sort(key=lambda n: (n[0], n[1]))

    end_q = max(n[0] + n[2] for n in out_notes)
    pickup = float(Fraction(piece.partial / piece.unit).limit_denominator(48))

    def bar_start(n: int) -> float:
        return float(bar_q * (n if piece.partial else n - 1))

    phrases = []
    for i, (name, a, b) in enumerate(piece.phrases):
        start = 0.0 if i == 0 else bar_start(a) - (pickup if piece.phrase_pickup else 0.0)
        end = bar_start(b + 1) - (pickup if piece.phrase_pickup else 0.0)
        if i == len(piece.phrases) - 1:
            end = max(bar_start(b + 1), end_q)
        phrases.append([name, start, end])

    # Phrases with identical notes (relative to their start) share a difficulty group.
    groups: dict[tuple, str] = {}
    out_phrases = []
    for i, (name, s, e) in enumerate(phrases):
        sig = tuple((round(n[0] - s, 4), n[1], n[4]) for n in out_notes if s - 1e-6 <= n[0] < e - 1e-6)
        if sig not in groups:
            groups[sig] = f'g{len(groups)}'
        out_phrases.append([name, groups[sig], round(s, 5), round(e, 5)])

    def at_q(q: float) -> float:
        return round(float(Fraction(q / piece.unit).limit_denominator(96) + lead), 5)

    def kept(rows: list[tuple[str, float, float]]) -> list[tuple[str, float, float]]:
        return [r for r in rows if piece.cut is None or r[2] <= piece.cut + 1e-6]

    marks = marks or {'slur': [], 'pedal': []}
    onsets = {(h, round(n[0], 3)) for n in out_notes for h in 'RL' if n[4] == h}
    # a slur is kept when both its ends are notes of the hand it is written for (grace notes are gone, moved chords too)
    slurs = [[h, at_q(a), at_q(b)] for h, a, b in kept(marks['slur']) if (h, round(at_q(a), 3)) in onsets and (h, round(at_q(b), 3)) in onsets]
    pedal = sorted({(at_q(a), at_q(b)) for _, a, b in kept(marks['pedal'])})

    return {
        'id': piece.id,
        'title': piece.title,
        'composer': piece.composer,
        'credit': piece.credit,
        'category': piece.category,
        'stars': piece.stars,
        'description': piece.description,
        'bpm': piece.bpm,
        'meter': {'num': num, 'den': den},
        **({'writtenMeter': {'num': piece.written[0], 'den': piece.written[1]}} if piece.written else {}),
        'keyName': piece.key,
        'source': piece.source | {'fixes': [f[4] for f in piece.fixes] + [m[6] for m in piece.moves]},
        **({'tempos': [[round(float(Fraction(q / piece.unit).limit_denominator(96) + lead), 5), bpm] for q, bpm in tempos]}
           if piece.tempo_map and tempos else {}),
        **({'tuplets': True} if piece.tuplets or has_triplets(out_notes, piece.unit) else {}),
        **({'slurs': slurs} if slurs else {}),
        **({'pedal': [list(p) for p in pedal]} if pedal else {}),
        'phrases': out_phrases,
        'notes': out_notes,
    }


def has_triplets(notes: list[list], unit: float) -> bool:
    """Some onsets fall on thirds of a beat: the score writes triplets."""
    third = [q for q in (n[0] * unit for n in notes) if abs(q * 3 - round(q * 3)) < 0.01 and abs(q * 4 - round(q * 4)) > 0.01]
    return len(third) >= 4


def to_ts(data: dict) -> str:
    head = {k: v for k, v in data.items() if k not in ('phrases', 'notes')}
    lines = [
        '// Generated by scripts/import-score.py from a Mutopia Project LilyPond source. Do not edit by hand:',
        '// change the piece in the script and run it again.',
        "import type { ScoreData } from '../classics';",
        '',
        'const data: ScoreData = {',
    ]
    for k, v in head.items():
        lines.append(f'  {k}: {json.dumps(v, ensure_ascii=False)},')
    lines.append('  phrases: [')
    for ph in data['phrases']:
        lines.append(f'    {json.dumps(ph, ensure_ascii=False)},')
    lines.append('  ],')
    lines.append('  // [quarter, midi, duration in quarters, velocity, hand]')
    lines.append('  notes: [')
    row: list[str] = []
    for n in data['notes']:
        row.append(json.dumps(n, separators=(',', ':')))
        if len(row) == 6:
            lines.append('    ' + ', '.join(row) + ',')
            row = []
    if row:
        lines.append('    ' + ', '.join(row) + ',')
    lines.append('  ],')
    lines.append('};')
    lines.append('')
    lines.append('export default data;')
    return '\n'.join(lines) + '\n'


def main(argv: list[str]) -> int:
    only = argv[0] if argv else ''
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        for piece in PIECES:
            if only and only not in piece.id:
                continue
            mid = render(piece, Path(td))
            data = convert(piece, read_midi(mid), TEMPOS.get(str(mid)), read_marks(mid.parent / 'out.marks'))
            path = OUT / f'{piece.id}.ts'
            path.write_text(to_ts(data), encoding='utf-8')
            n = data['notes']
            secs = max(x[0] + x[2] for x in n) * 60 / piece.bpm
            if data.get('tempos'):
                tm = data['tempos']
                end = max(x[0] + x[2] for x in n)
                secs = sum((min(end, tm[i + 1][0] if i + 1 < len(tm) else end) - q) * 60 / bpm for i, (q, bpm) in enumerate(tm) if q < end)
            print(f'{piece.id}: {len(n)} notes, {len(data["phrases"])} phrases, {secs:.0f} s -> {path.relative_to(ROOT)}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
