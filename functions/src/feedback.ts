import type { Language } from './message.js';

/** The part of `Feedback` in schema/ that the notification shows. */
export interface FeedbackData {
  type: 'message' | 'crash' | 'import' | 'report';
  text?: string;
  url?: string;
}

const MAX_BODY_LENGTH = 500;

const titles: Record<Language, Record<FeedbackData['type'], string>> = {
  en: { message: 'New feedback', crash: 'Feedback on a crash', import: 'Recipe page not supported', report: 'Shared recipe reported' },
  de: { message: 'Neues Feedback', crash: 'Feedback zu einem Absturz', import: 'Rezeptseite nicht unterstützt', report: 'Geteiltes Rezept gemeldet' },
};

/** What to tell a maintainer about new feedback. */
export function feedbackMessage({ type, text, url }: FeedbackData, language: Language): { title: string; body: string } {
  const body = text ?? url ?? '';
  return {
    title: titles[language][type],
    body: body.length > MAX_BODY_LENGTH ? `${body.slice(0, MAX_BODY_LENGTH - 1)}…` : body,
  };
}
