import { useCallback, useRef, type ComponentRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, View } from 'react-native';
import { useAnimatedRef } from 'react-native-reanimated';
import type Animated from 'react-native-reanimated';
import type { InputRef } from '../../ui/components';

/** Space below a field that is scrolled into view, for what appears below the line being edited. */
const REVEAL_MARGIN = 56;

/**
 * Brings a field above the keyboard. On its own, the list only scrolls when a visible field gets focus, not when a new
 * line appears below or the field moves down.
 */
export function useReveal() {
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  /** What the keyboard leaves of the form. */
  const viewport = useRef<ComponentRef<typeof View>>(null);
  const scrollOffset = useRef(0);

  const reveal = useCallback(
    (input: InputRef | null | undefined) => {
      const check = () => {
        const frame = viewport.current;
        if (!input || !frame) return;
        input.measureInWindow((_x, y, _width, height) => {
          frame.measureInWindow((_frameX, top, _frameWidth, frameHeight) => {
            const hidden = y + height + REVEAL_MARGIN - (top + frameHeight);
            if (hidden > 0) scrollRef.current?.scrollTo({ y: scrollOffset.current + hidden, animated: true });
          });
        });
      };
      // Once right after the layout, once when the lines have moved into place.
      setTimeout(check, 60);
      setTimeout(check, 400);
    },
    [scrollRef],
  );

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffset.current = event.nativeEvent.contentOffset.y;
  }, []);

  return { scrollRef, viewport, onScroll, reveal };
}
