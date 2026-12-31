import { describe, it, expect, vi } from 'vitest';
import { createRef, useState } from 'react';
import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StudyPanel, { type StudyDropZone } from './StudyPanel.js';
import LiveField from './LiveField.js';
import { buildEdge } from '../buildEdge.js';
import { PREDEFINED_CONNECTION_TYPES as TYPES } from '../connectionTypes.js';
import { addHeading, newStudy, placeVerse, type Study } from '../study.js';

let start = addHeading(addHeading(newStudy('What happens after death?'), 'a', 'First'), 'b', 'Second');
start = placeVerse(placeVerse(start, '2.13', 'a'), '2.22', 'a');

function setup({ isMobile = false, covered = false } = {}) {
  const onDropVerse = vi.fn();
  const zone = createRef<StudyDropZone>();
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
        isMobile={isMobile}
        covered={covered}
        onDropVerse={onDropVerse}
        dropZone={zone}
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
  return { user: userEvent.setup(), onLinkReason, onShowVerse, onDropVerse, zone, study: () => now.study, lists: () => now.study.outline.map((h) => h.verses.join(' ')) };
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

/**
 * jsdom lays nothing out, so give the panel a layout: 420 wide at x 1000, the
 * outline scrolling from 100 to 700. Heading "First" spans 200-400 with 2.13
 * and 2.22 in it, "Second" 420-500 and empty, "Not placed yet" 540-640.
 */
function layOut() {
  const at = (top: number, bottom: number) => new DOMRect(1000, top, 420, bottom - top);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.matches('.study-panel')) return at(68, 760);
    if (this.matches('.study-scroll')) return at(100, 700);
    if (this.matches('[data-heading="a"]')) return at(200, 400);
    if (this.matches('[data-heading="b"]')) return at(420, 500);
    if (this.matches('[data-verse="2.13"]')) return at(240, 320);
    if (this.matches('[data-verse="2.22"]')) return at(320, 400);
    if (this.matches('section[aria-labelledby="study-loose"]')) return at(540, 640);
    return at(0, 0);
  });
}
const line = () => document.querySelector('.study-drop');

describe('a card carried over from the canvas', () => {
  it('shows where it will land, and lands there', () => {
    const { zone } = setup();
    layOut();
    act(() => void expect(zone.current!.over(1200, 330, '8.6')).toBe(true));
    expect(line()!.closest('[data-verse]')).toHaveAttribute('data-verse', '2.22');
    act(() => void expect(zone.current!.drop()).toEqual({ heading: 'a', before: '2.22' }));
    expect(line()).toBeNull();
    expect(screen.getByText('8.6: under First')).toBeInTheDocument();
  });

  it('lands at the end of a list, under an empty heading, or without a place', () => {
    const { zone } = setup();
    layOut();
    for (const [y, spot] of [
      [395, { heading: 'a', before: null }],
      [450, { heading: 'b', before: null }],
      [600, { heading: null, before: null }],
    ] as const) {
      act(() => void zone.current!.over(1200, y, '8.6'));
      expect(document.querySelectorAll('.study-drop')).toHaveLength(1);
      act(() => void expect(zone.current!.drop()).toEqual(spot));
    }
  });

  it('lands nowhere else on the panel, and nowhere off it', () => {
    const { zone } = setup();
    layOut();
    // The top bar, the question, the conclusion, the buttons at the bottom.
    for (const y of [80, 130, 680, 740]) {
      act(() => void expect(zone.current!.over(1200, y, '8.6')).toBe(true));
      expect(line()).toBeNull();
      act(() => void expect(zone.current!.drop()).toBeNull());
    }
    act(() => void zone.current!.over(1200, 330, '8.6'));
    act(() => void expect(zone.current!.over(900, 330, '8.6')).toBe(false));
    expect(line()).toBeNull();
    act(() => void expect(zone.current!.drop()).toBeNull());
  });

  it('passes by while a verse is open over the panel', () => {
    const { zone } = setup({ covered: true });
    layOut();
    expect(zone.current!.over(1200, 330, '8.6')).toBe(false);
  });

  it('scrolls the outline while held near its top or bottom', async () => {
    const { zone } = setup();
    layOut();
    const box = document.querySelector('.study-scroll')!;
    act(() => void zone.current!.over(1200, 690, '8.6'));
    await vi.waitFor(() => expect(box.scrollTop).toBeGreaterThan(20));
    act(() => void zone.current!.over(1200, 110, '8.6'));
    await vi.waitFor(() => expect(box.scrollTop).toBe(0));
    act(() => void zone.current!.over(1200, 690, '8.6'));
    act(() => void zone.current!.drop());
    const rest = box.scrollTop;
    await new Promise((r) => setTimeout(r, 60));
    expect(box.scrollTop).toBe(rest);
  });
});

describe('a verse dragged from the chapters', () => {
  const drag = (kind: 'dragOver' | 'drop', y: number, types = ['verseid']) => {
    const e = createEvent[kind](screen.getByRole('complementary'), {
      dataTransfer: { types, getData: () => '4.9', dropEffect: 'none' },
    });
    Object.defineProperties(e, { clientX: { value: 1200 }, clientY: { value: y } });
    fireEvent(screen.getByRole('complementary'), e);
    return e.defaultPrevented;
  };

  it('is taken by a list and refused by the rest of the panel', () => {
    const { onDropVerse } = setup();
    layOut();
    expect(drag('dragOver', 130)).toBe(false);
    drag('drop', 130);
    expect(onDropVerse).not.toHaveBeenCalled();
    expect(drag('dragOver', 250)).toBe(true);
    expect(line()!.closest('[data-verse]')).toHaveAttribute('data-verse', '2.13');
    drag('drop', 250);
    expect(onDropVerse).toHaveBeenCalledExactlyOnceWith('4.9', { heading: 'a', before: '2.13' });
    expect(line()).toBeNull();
  });

  it('is told apart from text dragged into a field', () => {
    setup();
    layOut();
    expect(drag('dragOver', 250, ['text/plain'])).toBe(false);
    expect(line()).toBeNull();
  });
});

describe('an empty heading, and a phone', () => {
  it('says where verses come from', () => {
    setup();
    expect(screen.getByText('Drag a verse here, from the canvas or the chapters.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('moves a verse by choosing a heading', async () => {
    const { user, lists } = setup({ isMobile: true });
    expect(screen.getByText('Move a verse here.')).toBeInTheDocument();
    const menu = screen.getByRole('combobox', { name: 'Move 8.6 to a heading' });
    expect(within(menu).getAllByRole('option').map((o) => o.textContent)).toEqual(['Move to…', 'First', 'Second']);
    await user.selectOptions(menu, 'Second');
    expect(lists()).toEqual(['2.13 2.22', '8.6']);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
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
