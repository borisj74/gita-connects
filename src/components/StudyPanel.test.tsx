import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StudyPanel from './StudyPanel.js';
import LiveField from './LiveField.js';
import { buildEdge } from '../buildEdge.js';
import { PREDEFINED_CONNECTION_TYPES as TYPES } from '../connectionTypes.js';
import { addHeading, newStudy, placeVerse, type Study } from '../study.js';

let start = addHeading(addHeading(newStudy('What happens after death?'), 'a', 'First'), 'b', 'Second');
start = placeVerse(placeVerse(start, '2.13', 'a'), '2.22', 'a');

function setup() {
  const onLinkReason = vi.fn();
  const onShowVerse = vi.fn();
  const now: { study: Study } = { study: start };
  function Host() {
    const [study, setStudy] = useState(start);
    return (
      <StudyPanel
        study={study}
        verses={['2.13', '2.22', '8.6']}
        edges={[buildEdge({ from: '2.22', to: '2.13', type: 'parallel', description: 'User-created connection', strength: 5 }, TYPES, 'user-x')]}
        connectionTypes={TYPES}
        notes={{ '8.6': { text: 'My note on 8.6', updatedAt: 1 } }}
        status="Saved"
        isMobile={false}
        covered={false}
        onEdit={(edit) => {
          now.study = edit(now.study);
          setStudy(now.study);
        }}
        onLinkReason={onLinkReason}
        onShowVerse={onShowVerse}
        onCopy={() => {}}
        onPdf={async () => {}}
        onClose={() => {}}
      />
    );
  }
  render(<Host />);
  return { user: userEvent.setup(), onLinkReason, onShowVerse, study: () => now.study, lists: () => now.study.outline.map((h) => h.verses.join(' ')) };
}

describe('the study panel', () => {
  it('goes from the question to the conclusion', () => {
    setup();
    const boxes = screen.getAllByRole('textbox').map((b) => b.getAttribute('aria-label'));
    expect(boxes[0]).toBe('Question');
    expect(boxes.at(-1)).toBe('Conclusion');
    expect(screen.getByText('Not placed yet (1)')).toBeInTheDocument();
  });

  it('moves a verse by keyboard, across headings and out, and says where it is', async () => {
    const { user, lists } = setup();
    screen.getByRole('button', { name: 'Move 2.13' }).focus();
    await user.keyboard(' {ArrowDown}');
    expect(lists()).toEqual(['2.22 2.13', '']);
    await user.keyboard('{ArrowDown}');
    expect(lists()).toEqual(['2.22', '2.13']);
    expect(screen.getByText('2.13: under Second')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move 2.13' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(lists()).toEqual(['2.22', '']);
    await user.keyboard('{ArrowUp}{Escape}{ArrowUp}');
    expect(lists()).toEqual(['2.22', '2.13']);
  });

  it('moves a heading by keyboard', async () => {
    const { user, study } = setup();
    screen.getByRole('button', { name: 'Move heading Second' }).focus();
    await user.keyboard(' {ArrowUp}');
    expect(study().outline.map((h) => h.title)).toEqual(['Second', 'First']);
  });

  it('shows the connection between neighbors, without default words, and takes my reason', async () => {
    const { user, onLinkReason } = setup();
    const box = screen.getByRole('textbox', { name: 'Why 2.22 and 2.13 are connected' });
    expect(box).toHaveValue('');
    expect(screen.getByText('Parallel')).toBeInTheDocument();
    await user.type(box, 'So');
    expect(onLinkReason).toHaveBeenLastCalledWith('2.22-2.13-parallel-user-x', 'So');
  });

  it('starts a reason from my note, and keeps the two apart', async () => {
    const { user, study } = setup();
    await user.click(screen.getByRole('button', { name: 'Start from my note' }));
    await user.type(screen.getByRole('textbox', { name: 'Why 8.6 belongs here' }), '!');
    expect(study().reasons['8.6'].text).toBe('My note on 8.6!');
    expect(screen.queryByRole('button', { name: 'Start from my note' })).not.toBeInTheDocument();
  });

  it('removes a heading without losing its verses, and finds a card', async () => {
    const { user, onShowVerse } = setup();
    await user.click(screen.getByRole('button', { name: 'Remove heading First' }));
    expect(screen.getByText('Not placed yet (3)')).toBeInTheDocument();
    await user.click(within(screen.getByRole('complementary')).getAllByTitle('Show the card on the canvas')[0]);
    expect(onShowVerse).toHaveBeenCalledWith('2.13');
  });
});

describe('a text box that is saved as it is typed', () => {
  it('shows what was typed while its value is on the way, and takes undo', () => {
    const { rerender } = render(<LiveField label="x" value="one" onChange={() => {}} />);
    const box = screen.getByRole('textbox');
    return userEvent.type(box, ' two').then(() => {
      expect(box).toHaveValue('one two');
      rerender(<LiveField label="x" value="one " onChange={() => {}} />);
      expect(box).toHaveValue('one two');
      rerender(<LiveField label="x" value="one two" onChange={() => {}} />);
      rerender(<LiveField label="x" value="one" onChange={() => {}} />);
      expect(box).toHaveValue('one');
    });
  });
});
