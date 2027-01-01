import { Component } from 'react';
import type { Positions, RowMotion } from './rowMotion.js';

interface BeforeMoveProps {
  motion: RowMotion;
  /** Changes whenever a row is added, removed or moved. */
  order: string;
  /** The row to keep in view, if the keyboard is on one. */
  follow: () => HTMLElement | null;
}

/**
 * Notes where the rows are just before React moves them, and slides them from
 * there. A class, because only a class is told in time.
 */
export default class BeforeMove extends Component<BeforeMoveProps> {
  getSnapshotBeforeUpdate(prev: BeforeMoveProps): Positions | null {
    return prev.order === this.props.order ? null : this.props.motion.positions();
  }

  componentDidUpdate(_prev: BeforeMoveProps, _state: unknown, before: Positions | null) {
    if (before) this.props.motion.settle(before, this.props.follow());
  }

  render() {
    return null;
  }
}
