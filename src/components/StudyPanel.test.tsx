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
  const onRemoveVerse = vi.fn();
  const zone = createRef<StudyDropZone>();
  const onLinkReason = vi.fn();
  const onShowVerse = vi.fn();
  const now: { study: Study } = { study: start };
  function Host() {
    const [study, setStudy] = useState(start);
    const [verses, setVerses] = useState(['2.13', '2.22', '8.6']);
    return (
      <StudyPanel
        study={study}
        verses={verses}
        edges={[buildEdge({ from: '2.22', to: '2.13', type: 'parallel', description: 'User-created connection', strength: 5 }, TYPES, 'user-x')]}
        connectionTypes={TYPES}
        notes={{ '8.6': { text: 'My note on 8.6', updatedAt: 1 } }}
        status="Saved"
        isMobile={isMobile}
        covered={covered}
        onDropVerse={onDropVerse}
        onRemoveVerse={(id) => {
          onRemoveVerse(id);
          setVerses((all) => all.filter((v) => v !== id));
        }}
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
  return { user: userEvent.setup(), onLinkReason, onShowVerse, onDropVerse, onRemoveVerse, zone, study: () => now.study, lists: () => now.study.outline.map((h) => h.verses.join(' ')) };
}

describe('the study panel', () => {
  it('goes from the question to the conclusion', () => {
    setup();
    const boxes = screen.getAllByRole('textbox').map((b) => b.getAttribute('aria-label'));
    expect(boxes[0]).toBe('Question');
    expect(boxes.at(-1)).toBe('Conclusion');
    expect(screen.getByText('Not placed yet (1)')).toBeInTheDocument();
  });

  it('calls each part of the answer a topic, in every word seen or read aloud', async () => {
    const { user, study } = setup();
    expect(screen.getByRole('heading', { name: 'Your answer' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a topic' }));
    expect(screen.getAllByRole('textbox', { name: 'Topic' })).toHaveLength(3);
    expect(screen.getAllByPlaceholderText('Name this topic, like: The self goes on')).toHaveLength(3);
    const panel = screen.getByRole('complementary');
    const words = () =>
      [panel, ...panel.querySelectorAll('*')]
        .flatMap((e) => ['aria-label', 'title', 'placeholder'].map((a) => e.getAttribute(a) ?? ''))
        .concat(panel.textContent ?? '')
        .join(' ');
    expect(words()).not.toMatch(/heading/i);
    for (const name of ['Remove topic First', 'Remove topic Second', 'Remove topic']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('title', 'Remove this topic. Its verses stay in the study.');
      await user.click(button);
      expect(words()).toContain('Topic removed.');
    }
    expect(study().outline).toEqual([]);
    expect(screen.getByText('Group your verses by topic. Each topic is one part of your answer.')).toBeInTheDocument();
    expect(words()).not.toMatch(/heading/i);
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
    screen.getByRole('button', { name: 'Move topic Second' }).focus();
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
    await user.click(screen.getByRole('button', { name: 'Remove topic First' }));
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
const LAYOUT: [string, number, number][] = [
  ['.study-panel', 68, 760],
  ['.study-scroll', 100, 700],
  ['[data-slide="verse-2.13"], [data-verse="2.13"]', 240, 312],
  ['[data-slide="verse-2.22"], [data-verse="2.22"]', 320, 392],
  ['[data-slide="heading-a"]', 200, 230],
  ['[data-slide="heading-b"]', 420, 450],
  ['[data-heading="a"]', 200, 400],
  ['[data-heading="b"]', 420, 500],
  ['[data-slide="empty-b"]', 456, 500],
  ['[data-slide="add"]', 510, 530],
  ['[data-slide="verse-8.6"], [data-verse="8.6"]', 568, 640],
  ['section[aria-labelledby="study-loose"]', 540, 640],
];
function layOut() {
  // Matching selectors is slow and every move measures the whole panel, so an element's place is looked up once.
  const places = new WeakMap<Element, readonly [string, number, number]>();
  const of = (el: Element) => {
    const place = places.get(el) ?? LAYOUT.find(([what]) => el.matches(what)) ?? (['', 100, 100] as const);
    places.set(el, place);
    return place;
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [, top, bottom] = of(this);
    return new DOMRect(1000, top, 420, bottom - top);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: Element) {
    return of(this)[1] - 100;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: Element) {
    return of(this)[2] - of(this)[1];
  });
}
const row = (key: string) => document.querySelector<HTMLElement>(`[data-slide="${key}"]`)!;
const slides = () => [...document.querySelectorAll<HTMLElement>('[data-slide]')];
/** How far each row has made way, for those that have. Read from the attribute: parsing styles is slow here. */
const slid = (rows = slides()) =>
  Object.fromEntries(
    rows
      .map((el) => [el.dataset.slide!, Number(/translateY\((-?[\d.]+)px\)/.exec(el.getAttribute('style') ?? '')?.[1] ?? 0)] as const)
      .filter(([, by]) => by !== 0),
  );
/** The open space, as it is on the screen. */
const space = () => {
  const el = document.querySelector<HTMLElement>('.study-slot')!;
  return el.hidden ? null : [parseFloat(el.style.top) + 100, parseFloat(el.style.height)];
};
const pointer = (type: string, el: Element, y: number) => {
  const e = new MouseEvent(type, { bubbles: true, button: 0, clientY: y });
  fireEvent(el, e);
};

describe('a card carried over from the canvas', () => {
  it('shows where it will land, and lands there', () => {
    const { zone } = setup();
    layOut();
    act(() => void expect(zone.current!.over(1200, 330, '8.6')).toBe(true));
    // 2.22 and everything under it make way; what is above stays.
    expect(space()).toEqual([320, 72]);
    expect(slid()).toMatchObject({ 'verse-2.22': 80, 'heading-b': 80, conclusion: 80 });
    expect(slid()).not.toHaveProperty('verse-2.13');
    act(() => void expect(zone.current!.drop()).toEqual({ heading: 'a', before: '2.22' }));
    expect(space()).toBeNull();
    expect(slid()).toEqual({});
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
      expect(space()).not.toBeNull();
      act(() => void expect(zone.current!.drop()).toEqual(spot));
    }
  });

  it('lands nowhere else on the panel, and nowhere off it', () => {
    const { zone } = setup();
    layOut();
    // The top bar, the question, the conclusion, the buttons at the bottom.
    for (const y of [80, 130, 680, 740]) {
      act(() => void expect(zone.current!.over(1200, y, '8.6')).toBe(true));
      expect(space()).toBeNull();
      act(() => void expect(zone.current!.drop()).toBeNull());
    }
    act(() => void zone.current!.over(1200, 330, '8.6'));
    act(() => void expect(zone.current!.over(900, 330, '8.6')).toBe(false));
    expect(space()).toBeNull();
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
    await vi.waitFor(() => expect(box.scrollTop).toBeLessThanOrEqual(0));
    act(() => void zone.current!.over(1200, 690, '8.6'));
    act(() => void zone.current!.drop());
    const rest = box.scrollTop;
    await new Promise((r) => setTimeout(r, 60));
    expect(box.scrollTop).toBe(rest);
  });
});

describe('rows that slide', () => {
  it('opens a space in an empty heading in place of its text', () => {
    const { zone } = setup();
    layOut();
    act(() => void zone.current!.over(1200, 470, '8.6'));
    expect(space()).toEqual([456, 72]);
    expect(row('empty-b')).toHaveAttribute('data-filled');
    // The text is 44 high, so only the rest has to be made.
    expect(slid()).toMatchObject({ add: 28 });
    act(() => void zone.current!.over(900, 470, '8.6'));
    expect(row('empty-b')).not.toHaveAttribute('data-filled');
  });

  it('keeps one spot for one height, however far the rows have slid', () => {
    const { zone } = setup();
    layOut();
    // Found once: looking for them again after each of 1,768 moves took most of the time.
    const rows = slides();
    const down = Array.from({ length: 221 }, (_, i) => 200 + i * 2);
    for (const y of [...down, ...[...down].reverse()]) {
      act(() => void zone.current!.over(1200, y, '4.9'));
      const first = [space(), slid(rows)];
      for (let again = 0; again < 3; again++) {
        act(() => void zone.current!.over(1200, y, '4.9'));
        expect([y, space(), slid(rows)]).toEqual([y, ...first]);
      }
    }
    expect(slides().map((el) => rows.indexOf(el))).toEqual(rows.map((_, i) => i));
    act(() => void zone.current!.drop());
  });

  it('keeps hold of a heading that slides up from under the pointer', () => {
    const { zone } = setup();
    layOut();
    act(() => void zone.current!.over(1200, 390, '8.6'));
    expect(slid()).toMatchObject({ 'empty-b': 80 });
    // On the empty text as it is seen now, 80 below where it is laid out.
    act(() => void zone.current!.over(1200, 570, '8.6'));
    act(() => void zone.current!.over(1200, 571, '8.6'));
    act(() => void expect(zone.current!.drop()).toEqual({ heading: 'b', before: null }));
  });

  it('carries a row with the pointer, and leaves the study alone where it came from', () => {
    const { lists } = setup();
    layOut();
    const grip = screen.getByRole('button', { name: 'Move 2.13' });
    pointer('pointerdown', grip, 250);
    pointer('pointermove', grip, 262);
    expect(slid()).toEqual({ 'verse-2.13': 12 });
    expect(space()).toEqual([240, 72]);
    pointer('pointermove', grip, 380);
    expect(slid()).toMatchObject({ 'verse-2.13': 130, 'heading-b': 80 });
    expect(slid()).not.toHaveProperty('verse-2.22');
    pointer('pointermove', grip, 262);
    pointer('pointerup', grip, 262);
    expect(slid()).toEqual({});
    expect(lists()).toEqual(['2.13 2.22', '']);
  });

  it('drops a row in the space, and a heading in front of another', () => {
    const { lists, study } = setup();
    layOut();
    const grip = screen.getByRole('button', { name: 'Move 2.13' });
    pointer('pointerdown', grip, 250);
    pointer('pointermove', grip, 380);
    pointer('pointerup', grip, 380);
    expect(lists()).toEqual(['2.22 2.13', '']);

    const heading = screen.getByRole('button', { name: 'Move topic Second' });
    pointer('pointerdown', heading, 430);
    pointer('pointermove', heading, 210);
    expect(space()).toEqual([200, 30]);
    pointer('pointerup', heading, 210);
    expect(study().outline.map((h) => h.id)).toEqual(['b', 'a']);
  });

  it('slides every row that changes places, by keyboard too', async () => {
    const { user } = setup();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('.study-scroll')) return new DOMRect(0, 0, 420, 900);
      return new DOMRect(0, [...document.querySelectorAll('[data-slide]')].indexOf(this) * 80, 420, 72);
    });
    screen.getByRole('button', { name: 'Move 2.13' }).focus();
    await user.keyboard(' {ArrowDown}');
    expect(row('verse-2.13').style.transition).toContain('transform 220ms');
    expect(row('verse-2.22').style.transition).toContain('transform 220ms');
    expect(row('conclusion').style.transition).not.toContain('ms');
  });

  it('does not slide what is only typed', async () => {
    const { user } = setup();
    await user.type(screen.getByRole('textbox', { name: 'Why 2.13 belongs here' }), 'Hi');
    expect(row('verse-2.22').style.transition).toBe('');
  });

  it('changes places at once with reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn((media: string) => ({
      matches: media.includes('reduced-motion'), media, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })));
    const { zone, lists } = setup();
    layOut();
    act(() => void zone.current!.over(1200, 330, '8.6'));
    expect(row('verse-2.22').style.transition).not.toContain('ms');
    act(() => void zone.current!.over(900, 330, '8.6'));
    const grip = screen.getByRole('button', { name: 'Move 2.13' });
    pointer('pointerdown', grip, 250);
    pointer('pointermove', grip, 380);
    pointer('pointerup', grip, 380);
    expect(lists()).toEqual(['2.22 2.13', '']);
    expect(row('verse-2.13').style.transition).not.toContain('ms');
  });
});

describe('removing a verse', () => {
  it('has a button on every verse, placed or not', async () => {
    const { user, onRemoveVerse } = setup();
    for (const id of ['2.13', '2.22', '8.6']) {
      await user.click(screen.getByRole('button', { name: `Remove ${id} from the study` }));
      expect(onRemoveVerse).toHaveBeenLastCalledWith(id);
    }
  });

  it('works with Delete on a row, and keeps it from the canvas', async () => {
    const { user, onRemoveVerse } = setup();
    const canvas = vi.fn();
    document.addEventListener('keydown', canvas);
    screen.getByRole('button', { name: 'Move 2.13' }).focus();
    await user.keyboard('{Delete}');
    // On to the next row, so another press goes on from there.
    expect(screen.getByRole('button', { name: 'Move 2.22' })).toHaveFocus();
    await user.keyboard('{Backspace}');
    document.removeEventListener('keydown', canvas);
    expect(onRemoveVerse.mock.calls).toEqual([['2.13'], ['2.22']]);
    expect(canvas).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Move 8.6' })).toHaveFocus();
  });

  it('never happens while typing', async () => {
    const { user, onRemoveVerse } = setup();
    await user.type(screen.getByRole('textbox', { name: 'Why 2.13 belongs here' }), 'a{Backspace}{Backspace}{Delete}');
    await user.type(screen.getByRole('textbox', { name: 'Why 2.22 and 2.13 are connected' }), '{Delete}');
    expect(onRemoveVerse).not.toHaveBeenCalled();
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
    expect(space()).toEqual([240, 72]);
    drag('drop', 250);
    expect(onDropVerse).toHaveBeenCalledExactlyOnceWith('4.9', { heading: 'a', before: '2.13' });
    expect(space()).toBeNull();
  });

  it('is told apart from text dragged into a field', () => {
    setup();
    layOut();
    expect(drag('dragOver', 250, ['text/plain'])).toBe(false);
    expect(space()).toBeNull();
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
    const menu = screen.getByRole('combobox', { name: 'Move 8.6 to a topic' });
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
