import { GAME_TEXTS, type GameTextsBundle } from './gameTexts.js';
import { syncCardsFromGameTexts } from './cards.js';
import { syncAccessoriesFromGameTexts } from './accessories.js';

export type PartialGameTextsBundle = {
  glossary?: Record<string, string>;
  cards?: Record<string, Partial<GameTextsBundle['cards'][string]>>;
  accessories?: Record<string, Partial<GameTextsBundle['accessories'][string]>>;
  gunRelics?: Record<string, Partial<GameTextsBundle['gunRelics'][string]>>;
};

export function applyGameTextsPatch(patch: PartialGameTextsBundle): void {
  if (patch.glossary) {
    Object.assign(GAME_TEXTS.glossary, patch.glossary);
  }
  if (patch.cards) {
    for (const [id, entry] of Object.entries(patch.cards)) {
      if (!GAME_TEXTS.cards[id]) continue;
      if (typeof entry.name === 'string') GAME_TEXTS.cards[id].name = entry.name;
      if (typeof entry.description === 'string') GAME_TEXTS.cards[id].description = entry.description;
    }
  }
  if (patch.accessories) {
    for (const [id, entry] of Object.entries(patch.accessories)) {
      if (!GAME_TEXTS.accessories[id]) continue;
      if (typeof entry.name === 'string') GAME_TEXTS.accessories[id].name = entry.name;
      if (typeof entry.description === 'string') GAME_TEXTS.accessories[id].description = entry.description;
      if (typeof entry.archetype === 'string') GAME_TEXTS.accessories[id].archetype = entry.archetype;
    }
  }
  if (patch.gunRelics) {
    for (const [id, entry] of Object.entries(patch.gunRelics)) {
      if (!GAME_TEXTS.gunRelics[id]) continue;
      if (typeof entry.name === 'string') GAME_TEXTS.gunRelics[id].name = entry.name;
      if (typeof entry.badgeText === 'string') GAME_TEXTS.gunRelics[id].badgeText = entry.badgeText;
      if (typeof entry.description === 'string') GAME_TEXTS.gunRelics[id].description = entry.description;
    }
  }
  syncCardsFromGameTexts();
  syncAccessoriesFromGameTexts();
}
