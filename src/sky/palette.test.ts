import { describe, it, expect } from 'vitest';
import { CONNECTION_GUIDE } from '../connectionGuide.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { contrast, lightenForSky, skyTypes, unknownType } from './palette.js';

describe('kinds of line on the sky', () => {
  it('have their own lighter colors and leave the app colors alone', () => {
    const sky = skyTypes(PREDEFINED_CONNECTION_TYPES);
    expect(sky).toHaveLength(10);
    sky.forEach((t, i) => {
      expect(t.label).toBe(PREDEFINED_CONNECTION_TYPES[i].label);
      expect(t.color).not.toBe(PREDEFINED_CONNECTION_TYPES[i].color);
      expect(contrast(t.color, '#0f1829')).toBeGreaterThan(4.5);
      expect(t.meaning).not.toBe('');
    });
  });

  it('ask about the two verses by number, the first and the second', () => {
    const ask = Object.fromEntries(skyTypes(PREDEFINED_CONNECTION_TYPES).map((t) => [t.id, t.ask('2.34', '16.21')]));
    expect(ask).toEqual({
      sequential: 'Does 16.21 continue what 2.34 began?',
      thematic: 'Are 2.34 and 16.21 about the same thing?',
      progression: 'Does 16.21 take 2.34 further?',
      contrast: 'Does one show the problem and the other the way beyond it?',
      goal: 'Do 2.34 and 16.21 lead to the same destination?',
      dependency: 'Would 2.34 make sense without 16.21?',
      'question-answer': 'Is 16.21 the reply to 2.34?',
      definition: 'Do I need 2.34 to understand a word in 16.21?',
      illustration: 'Is 2.34 a picture of the idea in 16.21?',
      parallel: 'Is 16.21 the same point as 2.34, said again?',
    });
    // The canvas dialog and the help panel keep the general ones.
    expect(CONNECTION_GUIDE.dependency.ask).toBe('Would this verse make sense without that one?');
  });

  it('ask nothing for a kind the reader made or no longer has', () => {
    const [own] = skyTypes([{ id: 'custom-a', label: 'Reminds me of', color: '#3b82f6', isCustom: true }]);
    expect([own.ask('2.34', '16.21'), unknownType('gone').ask('2.34', '16.21')]).toEqual(['', '']);
  });

  it.each(['#000000', '#1a237e', '#7a1f1f', '#444', 'nonsense'])('lightens a dark custom color, %s', (hex) => {
    expect(contrast(lightenForSky(hex), '#0f1829')).toBeGreaterThanOrEqual(6.5);
  });

  it('leaves a color that already reads', () => {
    expect(lightenForSky('#ffd54f')).toBe('#ffd54f');
  });
});
