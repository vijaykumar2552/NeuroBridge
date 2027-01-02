import { CATEGORIZED_PHRASES, rankFrequentPhrases } from './communications';

export type GroupId = 'answers' | 'used' | 'essentials' | 'feelings' | 'comfort' | 'care' | 'questions' | 'social';

export interface PhraseGroup {
  id: GroupId;
  title: string;
  /** In the spelling of the phrase lists, which is also how their use is counted. */
  phrases: string[];
}

const ANSWERS = ['YES', 'NO', 'I DO NOT KNOW', 'PLEASE ASK ME AGAIN'];
const FEELINGS = ['I AM FINE', 'I AM HAPPY', 'I AM SAD', 'I AM TIRED', 'I AM WORRIED', 'I AM BORED'];

const ofCategory = (category: string) => CATEGORIZED_PHRASES.filter((p) => p.category === category && !ANSWERS.includes(p.text)).map((p) => p.text);

/** Every group stays short enough to be reached with a few movements of the eyes. */
export function phraseGroups(usage: Record<string, number>): PhraseGroup[] {
  const all = [...CATEGORIZED_PHRASES, ...[...ANSWERS, ...FEELINGS].filter((t) => !CATEGORIZED_PHRASES.some((p) => p.text === t)).map((text) => ({ id: text, category: 'Social' as const, text }))];
  const used = rankFrequentPhrases(all.filter((p) => (usage[p.text] ?? 0) > 0), usage, 6).map((p) => p.text);
  return [
    { id: 'answers', title: 'Yes or no', phrases: ANSWERS },
    // Only what this person really used. A list of guesses would not be "often used".
    ...(used.length > 0 ? [{ id: 'used' as const, title: 'Often used', phrases: used }] : []),
    { id: 'essentials', title: 'Essentials', phrases: ofCategory('Essentials') },
    { id: 'feelings', title: 'Feelings', phrases: FEELINGS },
    { id: 'comfort', title: 'Comfort', phrases: ofCategory('Comfort') },
    { id: 'care', title: 'Care and health', phrases: ofCategory('Care & Health') },
    { id: 'questions', title: 'Questions', phrases: ofCategory('Questions') },
    { id: 'social', title: 'Talking', phrases: ofCategory('Social') },
  ];
}

/** “I AM COLD” as “I am cold.” Easier to read, and no voice spells it letter by letter. */
export function asSentence(phrase: string): string {
  const low = phrase.toLowerCase().replace(/\bi\b/g, 'I');
  const text = low.charAt(0).toUpperCase() + low.slice(1);
  return /[.?!]$/.test(text) ? text : `${text}.`;
}
