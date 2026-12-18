import rawUiText from '../data/uiText.json';

export type UiTextSchema = typeof rawUiText;

export const UI_TEXT: UiTextSchema = structuredClone(rawUiText);

export function applyUiTextPatch(patch: Partial<Record<keyof UiTextSchema, Record<string, string>>>): void {
  for (const section of Object.keys(patch) as Array<keyof UiTextSchema>) {
    if (section === '_comment') continue;
    const incoming = patch[section];
    const target = UI_TEXT[section];
    if (incoming && typeof incoming === 'object' && target && typeof target === 'object') {
      Object.assign(target, incoming);
    }
  }
}
