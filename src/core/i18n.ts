// The interface in the player's language. English is written in the code and is the key: `t('Play again')` looks the
// sentence up in the chosen language and falls back to the English itself, so a missing entry is never a blank.
// `{name}` in a sentence is filled from the second argument, in both languages.

import { settings } from './settings';
import { TR, TR_PATTERNS } from '../i18n/tr';

export type Lang = 'en' | 'tr';
export const LANGS: { value: Lang; label: string }[] = [{ value: 'en', label: 'English' }, { value: 'tr', label: 'Türkçe' }];

const BOOKS: Record<Lang, Readonly<Record<string, string>> | null> = { en: null, tr: TR };
/** Names the app makes up as it goes (the phrases of an imported file), which no list can hold. */
const PATTERNS: Record<Lang, readonly (readonly [RegExp, string])[]> = { en: [], tr: TR_PATTERNS };

export type Vars = Record<string, string | number>;

export const lang = (): Lang => settings.get().lang;

/** The sentence in the chosen language. */
export function t(en: string, vars?: Vars): string {
  let out = BOOKS[lang()]?.[en];
  if (out === undefined) {
    const p = PATTERNS[lang()].find(([re]) => re.test(en));
    out = p ? en.replace(p[0], p[1]) : en;
  }
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}

/** One or many: `tn(3, '{n} play', '{n} plays')`. Turkish keeps the singular after a number; its book says so. */
export const tn = (n: number, one: string, many: string, vars: Vars = {}): string => t(n === 1 ? one : many, { n, ...vars });

/** Is there an entry for this sentence? (The coverage test asks.) */
export const translated = (en: string, l: Lang): boolean => l === 'en' || BOOKS[l]?.[en] !== undefined;

/** Numbers and dates as the chosen language writes them. */
export const locale = (): string => (lang() === 'tr' ? 'tr-TR' : 'en-GB');
export const num = (n: number): string => Math.round(n).toLocaleString(locale());
export const pct = (x: number): string => (lang() === 'tr' ? `%${Math.round(x * 100)}` : `${Math.round(x * 100)}%`);
export const shortDate = (ms: number): string => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
