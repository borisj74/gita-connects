import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SkyEngine } from './engine.js';
import { KeptField, NameField } from './panels.js';
import type { Group } from './work.js';

afterEach(cleanup);

const leave = (field: HTMLElement, text: string) => {
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};

describe("a constellation's name", () => {
  const field = (name: string | null) => {
    const nameGroup = vi.fn();
    const group: Group = { key: 'n1', name, lines: [], verses: [] };
    render(<NameField engine={{ nameGroup } as unknown as SkyEngine} group={group} placeholder="Name it" />);
    return { input: screen.getByLabelText<HTMLInputElement>('Constellation name'), nameGroup };
  };

  it.each(['', '   '])('comes back when the field is left with "%s"', (text) => {
    const { input, nameGroup } = field('Letting go');
    leave(input, text);
    expect(input.value).toBe('Letting go');
    expect(nameGroup).not.toHaveBeenCalled();
  });

  it('is kept when it is changed', () => {
    const { input, nameGroup } = field('Letting go');
    leave(input, ' Duty ');
    expect(nameGroup).toHaveBeenCalledWith('n1', 'Duty');
  });
});

it('lets a note be cleared', () => {
  const onKeep = vi.fn();
  render(<KeptField label="Note" placeholder="Add a note" value="Both let go." max={140} onKeep={onKeep} />);
  leave(screen.getByLabelText('Note'), '');
  expect(onKeep).toHaveBeenCalledWith('');
});
