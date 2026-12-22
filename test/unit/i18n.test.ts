import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  currentLanguage,
  languageFromLocale,
  setCurrentLanguage,
  subscribe,
  t,
  translators,
  type Plural,
} from '../../src/i18n/core';
import { de } from '../../src/i18n/de';
import { en } from '../../src/i18n/en';

const english: Record<string, string | Plural> = en;
const german: Record<string, string | Plural> = de;

/** The texts of an entry by form. A text without a count has only one. */
const forms = (entry: string | Plural): Record<string, string> => (typeof entry === 'string' ? { text: entry } : { ...entry });
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].sort();
const placeholdersByForm = (entry: string | Plural) =>
  Object.fromEntries(Object.entries(forms(entry)).map(([form, text]) => [form, placeholders(text)]));

afterEach(() => setCurrentLanguage('en'));

describe('Dictionaries', () => {
  it('have the same keys', () => {
    expect(Object.keys(german).sort()).toEqual(Object.keys(english).sort());
  });

  it.each(Object.keys(english))('%s has the same forms and placeholders', (key) => {
    expect(placeholdersByForm(german[key])).toEqual(placeholdersByForm(english[key]));
  });

  it.each([
    ['en', english],
    ['de', german],
  ])('%s has no empty text', (_, dictionary) => {
    const empty = Object.entries(dictionary).filter(([, entry]) => Object.values(forms(entry)).some((text) => !text.trim()));
    expect(empty).toEqual([]);
  });
});

describe('Language', () => {
  it.each([
    ['de', 'de'],
    ['de-AT', 'de'],
    ['en-US', 'en'],
    ['fr-FR', 'en'],
    [undefined, 'en'],
  ])('of the locale %s is %s', (locale, language) => {
    expect(languageFromLocale(locale)).toBe(language);
  });

  it('defaults to English', () => {
    expect(currentLanguage()).toBe('en');
    expect(t('common.cancel')).toBe('Cancel');
  });

  it('notifies subscribers of a change and switches t', () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    setCurrentLanguage('de');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(currentLanguage()).toBe('de');
    expect(t('common.cancel')).toBe('Abbrechen');

    // Setting the same language again is not a change.
    setCurrentLanguage('de');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setCurrentLanguage('en');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(t('common.cancel')).toBe('Cancel');
  });
});

describe('Translator', () => {
  it('fills in placeholders', () => {
    expect(translators.en('whoAmI.iAm', { name: 'Lia' })).toBe('I am Lia');
    expect(translators.en('recipeShopping.onListAmount', { amount: '500 g' })).toBe('already on the list: 500 g');
    expect(translators.de('recipeShopping.onListAmount', { amount: '500 g' })).toBe('schon auf der Liste: 500 g');
  });

  it('leaves placeholders without a value as they are', () => {
    expect(translators.en('whoAmI.iAm')).toBe('I am {name}');
  });

  it('picks the form that matches the count', () => {
    const texts = (language: 'en' | 'de') => [0, 1, 2].map((count) => translators[language]('legacy.lists', { count }));
    expect(texts('en')).toEqual(['0 lists', '1 list', '2 lists']);
    expect(texts('de')).toEqual(['0 Listen', '1 Liste', '2 Listen']);
  });
});
