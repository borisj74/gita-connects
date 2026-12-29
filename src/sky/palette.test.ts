import { describe, it, expect } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { contrast, lightenForSky, skyTypes } from './palette.js';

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

  it.each(['#000000', '#1a237e', '#7a1f1f', '#444', 'nonsense'])('lightens a dark custom color, %s', (hex) => {
    expect(contrast(lightenForSky(hex), '#0f1829')).toBeGreaterThanOrEqual(6.5);
  });

  it('leaves a color that already reads', () => {
    expect(lightenForSky('#ffd54f')).toBe('#ffd54f');
  });
});
