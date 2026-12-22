%% Cadenza: writes the slurs and the sustain pedal of a score to <output>.marks while LilyPond engraves it, one per
%% line: moment (whole notes), staff index (0 = upper), kind, span direction (-1 start, 1 stop).
%% Used by scripts/import-score.py; it changes nothing on the page or in the MIDI.
\version "2.24.0"

#(define cadenza-staves '())
#(define (cadenza-staff-index context)
   (let* ((staff (ly:context-find context 'Staff))
          (hit (assq staff cadenza-staves)))
     (if hit (cdr hit)
         (let ((n (length cadenza-staves)))
           (set! cadenza-staves (cons (cons staff n) cadenza-staves))
           n))))

#(define (cadenza-line context kind dir)
   (let* ((m (ly:context-current-moment context))
          (p (open-file (string-append (ly:parser-output-name) ".marks") "a")))
     (display (ly:format "~a\t~a\t~a\t~a\n"
                (exact->inexact (/ (ly:moment-main-numerator m) (ly:moment-main-denominator m)))
                (cadenza-staff-index context) kind dir) p)
     (close p)))

#(define (cadenza-span kind engraver event)
   (cadenza-line (ly:translator-context engraver) kind (ly:event-property event 'span-direction)))

#(define cadenza-staff-order
  (make-engraver
    ((initialize engraver) (cadenza-staff-index (ly:translator-context engraver)))))

#(define cadenza-voice-listener
  (make-engraver
    (listeners
      ((slur-event engraver event) (cadenza-span "slur" engraver event))
      ((phrasing-slur-event engraver event) (cadenza-span "phrase" engraver event)))))

#(define cadenza-pedal-listener
  (make-engraver
    (listeners
      ((sustain-event engraver event) (cadenza-span "pedal" engraver event)))))

\layout {
  \context { \Staff \consists #cadenza-staff-order \consists #cadenza-pedal-listener }
  \context { \Voice \consists #cadenza-voice-listener }
}
