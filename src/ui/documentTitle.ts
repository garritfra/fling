import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

/** The title of the browser tab while the screen is open, so that several tabs and bookmarks can be told apart. */
export function useDocumentTitle(title: string): void {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web') return;
      const before = document.title;
      document.title = `${title} – Pudding`;
      return () => {
        document.title = before;
      };
    }, [title]),
  );
}
