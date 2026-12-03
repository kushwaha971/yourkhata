import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, TextInput } from 'react-native';

import { space } from '../theme';

/** Room kept above the focused field for its label. */
const LABEL_ROOM = space[10];

/**
 * Keeps the field being typed in above the keyboard, with its label, for a
 * form in a ScrollView. While the keyboard is open the content is padded by
 * the keyboard's height, then scrolled so the focused input sits just under
 * the top — the button below it follows into view.
 *
 * Edge-to-edge Android (targetSdk 36) does not resize the window for the
 * keyboard, and a KeyboardAvoidingView did not shrink the view either: on a
 * 720x1280 phone the number field was half under the keyboard and "Send code"
 * wholly under it. Scrolling to the END instead cut the code boxes in half at
 * the top edge to make room for Resend, so the target is the focused field.
 */
export const useKeyboardAwareScroll = () => {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (e) => {
      setInset(e.endCoordinates.height);
      requestAnimationFrame(() => {
        const scroll = ref.current;
        const input = TextInput.State.currentlyFocusedInput();
        const content = scroll?.getInnerViewRef();
        if (!scroll || !input || !content) return;
        input.measureLayout(content, (_x, y) => scroll.scrollTo({ y: Math.max(0, y - LABEL_ROOM), animated: true }));
      });
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => setInset(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return { ref, inset };
};
