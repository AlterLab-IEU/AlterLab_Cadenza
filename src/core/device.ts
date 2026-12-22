// What differs between a Mac and everything else.

/** The key that plays softly on the computer keyboard, as it is printed: Option on a Mac, Alt elsewhere. */
export const softKey = (): string => (typeof navigator !== 'undefined' && /mac/i.test(navigator.platform ?? '') ? 'Option' : 'Alt');
