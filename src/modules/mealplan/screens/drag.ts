import { useEffect, useLayoutEffect, useState } from 'react';
import { Animated, Platform, type LayoutRectangle } from 'react-native';
import type { MealPlanEntry, WithId } from '../../../../schema';

type Entry = WithId<MealPlanEntry>;

/** How long a dish is held before it lifts. */
export const HOLD_MS = 350;
/** Less movement than this is holding a dish, not dragging it. */
const SLOP = 8;
/** This close to the upper or lower edge of the list, it scrolls. */
const EDGE = 72;
/** How far it scrolls per frame. */
const STEP = 10;

interface Handlers {
  /** The dish with this id, as it is now. */
  find: (entryId: string) => Entry | undefined;
  canDrop: (entry: Entry, date: string) => boolean;
  onDrop: (entry: Entry, date: string) => void;
  /** A dish was held and let go without moving. */
  onHold: (entry: Entry) => void;
}

interface Shown {
  /** The id of the dish that is lifted. */
  lifted: string | null;
  /** The day it would land on. */
  target: string | null;
}

/**
 * Dragging a dish to another day: holding lifts it, the day under the finger takes it. Days report
 * where they are in the list, so the list knows which day that is. One per Plan tab: it lives as long
 * as the tab and is fed by gestures, not by rendering.
 */
export class PlanDrag {
  /** How far the lifted dish is from its place. */
  readonly offset = new Animated.Value(0);
  private handlers: Handlers | null = null;
  private show: (shown: Shown) => void = () => {};
  private entry: Entry | null = null;
  private target: string | null = null;
  private days = new Map<string, LayoutRectangle>();
  private frame: {
    measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void;
  } | null = null;
  private list: {
    scrollTo: (to: { y: number; animated: boolean }) => void;
  } | null = null;
  /** Where the list is in the window. */
  private top = 0;
  private height = 0;
  private contentHeight = 0;
  private scrollY = 0;
  private scrollYAtLift = 0;
  private translation = 0;
  private fingerY = 0;
  private moved = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private heldAt = 0;

  /** The handlers of the latest render: a drag lasts longer than one. */
  use(handlers: Handlers) {
    this.handlers = handlers;
  }

  /** Around the list: its place in the window. */
  readonly setFrame = (frame: PlanDrag['frame']) => {
    this.frame = frame;
  };

  readonly setList = (list: PlanDrag['list']) => {
    this.list = list;
  };

  readonly onScroll = (event: { nativeEvent: { contentOffset: { y: number } } }) => {
    this.scrollY = event.nativeEvent.contentOffset.y;
  };

  readonly onContentSizeChange = (_width: number, height: number) => {
    this.contentHeight = height;
  };

  /** Finds where the list is in the window: when it is laid out, and when a dish lifts. */
  readonly measure = () => {
    this.frame?.measureInWindow((_x, y, _width, height) => {
      this.top = y;
      this.height = height;
    });
  };

  /** A day reports its place in the list. A day that is gone is none that `canDrop` allows. */
  setDay(date: string, box: LayoutRectangle) {
    this.days.set(date, box);
  }

  /**
   * `show`: tells the Plan tab what to show. In the browser, a finger that moves scrolls the page: not
   * while it carries a dish. Returns what undoes it.
   */
  attach(show: (shown: Shown) => void): () => void {
    this.show = show;
    const keep = (event: TouchEvent) => {
      if (this.entry && event.cancelable) event.preventDefault();
    };
    if (Platform.OS === 'web') document.addEventListener('touchmove', keep, { passive: false });
    return () => {
      if (Platform.OS === 'web') document.removeEventListener('touchmove', keep);
      this.stopScrolling();
    };
  }

  lift(entryId: string) {
    const entry = this.handlers?.find(entryId);
    if (!entry) return;
    this.entry = entry;
    this.target = null;
    this.translation = 0;
    this.moved = false;
    this.scrollYAtLift = this.scrollY;
    this.heldAt = Date.now();
    this.measure();
    this.offset.setValue(0);
    this.show({ lifted: entry.id, target: null });
    this.stopScrolling();
    this.timer = setInterval(() => this.scrollAtEdge(), 16);
  }

  /** `translation`: how far the finger went. `fingerY`: where it is in the window. */
  move(translation: number, fingerY: number) {
    if (!this.entry) return;
    this.translation = translation;
    this.fingerY = fingerY;
    this.moved = this.moved || Math.abs(translation) > SLOP;
    this.follow();
  }

  /** The finger let go of this dish, or never lifted it. */
  drop(entryId: string) {
    const { entry, target, moved } = this;
    if (entry?.id !== entryId) return;
    this.stopScrolling();
    this.entry = null;
    this.target = null;
    this.heldAt = Date.now();
    this.offset.setValue(0);
    this.show({ lifted: null, target: null });
    if (target) this.handlers?.onDrop(entry, target);
    else if (!moved) this.handlers?.onHold(entry);
  }

  /** True while a dish is held and right after: the tap that ends the hold is not a tap. */
  held(): boolean {
    return this.entry !== null || Date.now() - this.heldAt < 500;
  }

  private stopScrolling() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Puts the dish under the finger and finds the day there. */
  private follow() {
    const entry = this.entry;
    if (!entry) return;
    this.offset.setValue(this.translation + this.scrollY - this.scrollYAtLift);
    const y = this.fingerY - this.top + this.scrollY;
    let found: string | null = null;
    // A dish that is only held is not on its way anywhere.
    for (const [date, box] of this.moved ? this.days : []) {
      if (y >= box.y && y < box.y + box.height && this.handlers?.canDrop(entry, date)) found = date;
    }
    if (found === this.target) return;
    this.target = found;
    this.show({ lifted: entry.id, target: found });
  }

  /** Scrolls while the finger is near an edge of the list. */
  private scrollAtEdge() {
    if (!this.moved || this.height === 0) return;
    const direction = this.fingerY < this.top + EDGE ? -1 : this.fingerY > this.top + this.height - EDGE ? 1 : 0;
    const to = Math.max(0, Math.min(this.contentHeight - this.height, this.scrollY + direction * STEP));
    if (direction === 0 || to === this.scrollY) return;
    this.scrollY = to;
    this.list?.scrollTo({ y: to, animated: false });
    this.follow();
  }
}

/** The dragging of one Plan tab, and what it shows right now. */
export function usePlanDrag(handlers: Handlers): Shown & { drag: PlanDrag } {
  const [drag] = useState(() => new PlanDrag());
  const [shown, show] = useState<Shown>({ lifted: null, target: null });
  useLayoutEffect(() => drag.use(handlers));
  useEffect(() => drag.attach(show), [drag]);
  return { ...shown, drag };
}
