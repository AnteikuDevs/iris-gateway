import { describe, expect, it } from 'vitest';
import { renderTemplate } from './template-render.js';

describe('renderTemplate', () => {
  it('replaces named parameters and reports missing names', () => {
    expect(renderTemplate('Halo {{name}} — {{description}}', { name: 'Nia' })).toEqual({
      message: 'Halo Nia — ',
      missing: ['description'],
    });
  });

  it('supports repeated parameters and whitespace in placeholders', () => {
    expect(renderTemplate('{{ name }} / {{name}}', { name: 'IRIS' })).toEqual({
      message: 'IRIS / IRIS',
      missing: [],
    });
  });
});
