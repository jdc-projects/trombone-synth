import { describe, expect, it } from 'vitest';

import { modelName, sourceLabel } from './naming';

describe('naming', () => {
  it('names the chosen model, with my voice and any variant', () => {
    expect(modelName('professional', 'open', 'default')).toBe('professional model');
    expect(modelName('professional', 'open', 'larger-longer')).toBe(
      'professional model (larger, trained longer)',
    );
    expect(modelName('mine', 'cup', 'default')).toBe('model of my playing (cup mute)');
    expect(modelName('mine', 'harmon', 'longer')).toBe(
      'model of my playing (harmon mute; trained longer)',
    );
  });

  it('labels the source with the voice and variant only where they apply', () => {
    expect(sourceLabel('pitch-reference', 'cup', 'larger')).toBe('Sine wave');
    expect(sourceLabel('recording', 'cup', 'larger')).toBe('Real recording, Cup mute');
    expect(sourceLabel('mine', 'open', 'default')).toBe('My model, Open');
    expect(sourceLabel('professional', 'open', 'larger')).toBe('Professional model, larger');
  });
});
