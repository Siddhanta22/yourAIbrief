import type { Length } from './readerPrefs';

// How much each length holds, shared by the emailed brief and the edition
// page. Kept apart from the feed and email code so the page's switches can
// use it in the browser.

// Full stories after The Big One, by length (Skim, Read, Dive), shared across
// the sections by rank rather than given to each section in turn.
export const FULL_STORIES: Record<Length, number> = { quick: 4, standard: 9, deep: 16 };
export const ONE_LINERS: Record<Length, number> = { quick: 3, standard: 5, deep: 8 };
// "The other side" on at most this many opinion pieces per brief.
export const MAX_OTHER_SIDES = 2;
export const WORDS_PER_MINUTE = 230;
