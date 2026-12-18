import rawGameTexts from './gameTexts.json' with { type: 'json' };

export interface CardTextEntry {
  name: string;
  description: string;
}

export interface AccessoryTextEntry {
  name: string;
  description: string;
  archetype: string;
}

export interface GunRelicTextEntry {
  name: string;
  badgeText: string;
  description: string;
}

export interface GameTextsBundle {
  glossary: Record<string, string>;
  cards: Record<string, CardTextEntry>;
  accessories: Record<string, AccessoryTextEntry>;
  gunRelics: Record<string, GunRelicTextEntry>;
}

const initial: GameTextsBundle = {
  glossary: { ...rawGameTexts.glossary },
  cards: Object.fromEntries(
    Object.entries(rawGameTexts.cards).map(([k, v]) => [k, { ...v }]),
  ),
  accessories: Object.fromEntries(
    Object.entries(rawGameTexts.accessories).map(([k, v]) => [k, { ...v }]),
  ),
  gunRelics: Object.fromEntries(
    Object.entries(rawGameTexts.gunRelics).map(([k, v]) => [k, { ...v }]),
  ),
};

export const GAME_TEXTS: GameTextsBundle = initial;

export function getGlossaryExplanation(term: string): string | undefined {
  return GAME_TEXTS.glossary[term];
}

export function getAllGlossary(): Record<string, string> {
  return GAME_TEXTS.glossary;
}
