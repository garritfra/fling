import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import { Dimensions } from 'react-native';
import type { InputRef } from '../../ui/components';
import { splitLines } from './editor';

/** A line in the form. `value` is its state when the field was last left, `text` is what the field contains now. */
export interface Line<T> {
  key: string;
  text: string;
  value: T;
}

/** How the text of a line becomes its value and back. Must stay the same object between renders. */
export interface LineType<T> {
  read: (text: string, previous?: T) => T;
  write: (value: T) => string;
}

/**
 * A list that is written line by line (ingredients, steps). Enter creates the next line, an emptied line disappears,
 * and pasted text becomes one line per paragraph.
 */
export function useLines<T>(
  initial: T[],
  type: LineType<T>,
  {
    addInput,
    reveal,
    onDone,
  }: {
    /** The field below the lines. */
    addInput: RefObject<InputRef | null>;
    /** Brings a field above the keyboard. */
    reveal: (input: InputRef | null | undefined) => void;
    /** Enter in an empty line. Without it nothing happens: some people separate steps with an empty line. */
    onDone?: () => void;
  },
) {
  const [lines, setLines] = useState(() =>
    initial.map((value, index): Line<T> => ({ key: `initial${index}`, text: type.write(value), value })),
  );
  /** Text in the field below the lines that is not confirmed yet. */
  const [draft, setDraft] = useState('');
  /** The line that was last edited. It shows what else can be done with it. */
  const [active, setActive] = useState<string | null>(null);
  const added = useRef(0);
  const inputs = useRef(new Map<string, InputRef>());
  const lastSubmit = useRef(0);

  const newLine = useCallback(
    (text: string): Line<T> => {
      const value = type.read(text);
      return { key: `added${added.current++}`, text: type.write(value), value };
    },
    [type],
  );

  /**
   * Focuses a newly inserted line. The sortable list first mounts new lines off screen and then moves them into place;
   * if the field got focus before that, the view would jump to the start of the list.
   */
  const focusLine = useCallback(
    (key: string) => {
      let tries = 0;
      const retry = () => tries++ < 20 && setTimeout(attempt, 30);
      const attempt = () => {
        const input = inputs.current.get(key);
        if (!input) return retry();
        input.measureInWindow((x) => {
          if (x > Dimensions.get('window').width) return retry();
          input.focus();
          reveal(input);
        });
      };
      attempt();
    },
    [reveal],
  );

  const register = useCallback((key: string, input: InputRef | null) => {
    if (input) inputs.current.set(key, input);
    else inputs.current.delete(key);
  }, []);

  const insertAfter = useCallback(
    (key: string, inserted: Line<T>[]) =>
      setLines((current) => current.flatMap((line) => (line.key === key ? [line, ...inserted] : [line]))),
    [],
  );

  const change = useCallback(
    (key: string, text: string) => {
      const [first = '', ...rest] = text.includes('\n') ? splitLines(text) : [text];
      setLines((current) => current.map((line) => (line.key === key ? { ...line, text: first } : line)));
      if (rest.length > 0) insertAfter(key, rest.map(newLine));
    },
    [insertAfter, newLine],
  );

  /** Commits the text of a line, optionally with a change to its value. An emptied line disappears. */
  const commit = useCallback(
    (key: string, update: (value: T) => T = (value) => value) =>
      setLines((current) =>
        current.flatMap((line) => {
          if (line.key !== key) return [line];
          if (!line.text.trim()) return [];
          const value = update(type.read(line.text, line.value));
          return [{ key, value, text: type.write(value) }];
        }),
      ),
    [type],
  );

  const remove = useCallback((key: string) => setLines((current) => current.filter((line) => line.key !== key)), []);

  const submit = useCallback(
    (key: string, empty: boolean) => {
      // Some keyboards report Enter twice; that should not create two lines.
      if (Date.now() - lastSubmit.current < 300) return;
      lastSubmit.current = Date.now();
      // The empty line disappears as soon as the field loses focus.
      if (empty) return onDone?.();
      const next = newLine('');
      insertAfter(key, [next]);
      focusLine(next.key);
    },
    [focusLine, insertAfter, newLine, onDone],
  );

  const changeDraft = useCallback(
    (text: string) => {
      if (!text.includes('\n')) return setDraft(text);
      const pasted = splitLines(text).map(newLine);
      setLines((current) => [...current, ...pasted]);
      setDraft('');
      reveal(addInput.current);
    },
    [addInput, newLine, reveal],
  );

  function submitDraft() {
    if (!draft.trim()) return onDone?.();
    setLines([...lines, newLine(draft)]);
    setDraft('');
    // The field moves down by the new line and should stay above the keyboard.
    reveal(addInput.current);
  }

  const reorder = useCallback(
    (moved: Line<T>[]) =>
      setLines((current) => moved.map((line) => current.find((other) => other.key === line.key) ?? line)),
    [],
  );

  /** Everything that was written, including what is not confirmed yet. */
  const values = useMemo(
    () => [
      ...lines.filter((line) => line.text.trim()).map((line) => type.read(line.text, line.value)),
      ...(draft.trim() ? [type.read(draft)] : []),
    ],
    [lines, draft, type],
  );

  return {
    lines,
    values,
    draft,
    active,
    register,
    change,
    commit,
    remove,
    submit,
    changeDraft,
    submitDraft,
    setActive,
    reorder,
  };
}

export type Lines<T> = ReturnType<typeof useLines<T>>;
