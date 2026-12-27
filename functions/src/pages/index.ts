import type { Request, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { Invite, ListLink, SharedRecipe, type Feedback, type SharedRecipeOwner } from '../../../schema/index.js';
import { languageFromLocale, type Language } from '../../../src/i18n/core.js';
import { isLinkToken, recipePath } from '../../../src/lib/links.js';
import { aboutPage } from './about.js';
import { webOrigin } from './app.js';
import { securityHeaders } from './html.js';
import { joinPage } from './join.js';
import { listPage } from './list.js';
import { goneRecipePage, recipePage, reportedPage, reportPage } from './recipe.js';

/** Together for all reports about a page on one day, so that nobody can fill up the database. */
const MAX_REPORT_LENGTH = 10_000;

/** The shared recipe, as long as its link works. Same condition as in firestore.rules. */
export async function findSharedRecipe(db: Firestore, id: string): Promise<SharedRecipe | undefined> {
  const ref = db.doc(`sharedRecipes/${id}`);
  const [page, owner] = await db.getAll(ref, ref.collection('private').doc('owner'));
  if (!page.exists || !owner.exists) return undefined;
  const { householdId, recipeId } = owner.data() as SharedRecipeOwner;
  const recipe = await db.doc(`households/${householdId}/recipes/${recipeId}`).get();
  if (recipe.get('share.id') !== id) return undefined;
  return SharedRecipe.safeParse(page.data()).data;
}

/** Keeps a report as feedback, which tells the maintainers about the first one for a page each day. */
export async function saveReport(db: Firestore, id: string, text: string, email: string, now: Date): Promise<void> {
  const ref = db.doc(`feedback/report_${id}_${now.toISOString().slice(0, 10)}`);
  const report = [text.trim().slice(0, 4000), email.trim().slice(0, 200)].filter(Boolean).join('\n');
  await db.runTransaction(async (transaction) => {
    const before = (await transaction.get(ref)).data() as Feedback | undefined;
    const all = before?.text ? `${before.text}\n\n${report}` : report;
    if (all.length > MAX_REPORT_LENGTH) return;
    transaction.set(
      ref,
      { type: 'report', text: all, url: webOrigin + recipePath(id), ...(before ? {} : { createdAt: FieldValue.serverTimestamp() }) },
      { merge: true },
    );
  });
}

const field = (value: unknown) => (typeof value === 'string' ? value : '');

type Answer = { status: number; body: string; cache?: string };

async function answerInvitation(db: Firestore, id: string, request: Request, language: Language): Promise<Answer> {
  // Codes to type in are short enough to be guessed, so only links have a page.
  const token = isLinkToken(id) ? id : '';
  const data = token ? (await db.doc(`invites/${token}`).get()).data() : undefined;
  const invite = Invite.safeParse(data).data;
  return { status: invite ? 200 : 404, body: joinPage(token, invite, language, request.get('user-agent') ?? '', Date.now()) };
}

/** What the link of a list says, as long as it works. Same condition as in firestore.rules. */
async function findListLink(db: Firestore, token: string): Promise<ListLink | undefined> {
  const link = ListLink.safeParse((await db.doc(`listLinks/${token}`).get()).data()).data;
  if (!link) return undefined;
  const list = await db.doc(`households/${link.householdId}/checklists/${link.checklistId}`).get();
  return list.get('share.link') === token ? link : undefined;
}

async function answerList(db: Firestore, id: string, language: Language): Promise<Answer> {
  const token = isLinkToken(id) ? id : '';
  const link = token ? await findListLink(db, token) : undefined;
  return { status: link ? 200 : 404, body: listPage(token, link, language) };
}

async function answerReport(db: Firestore, id: string, name: string, request: Request, language: Language): Promise<Answer> {
  if (request.method !== 'POST') return { status: 200, body: reportPage(id, name, language) };
  const text = field(request.body?.text);
  if (!text.trim()) return { status: 400, body: reportPage(id, name, language) };
  await saveReport(db, id, text, field(request.body?.email), new Date());
  return { status: 200, body: reportedPage(id, language) };
}

async function answerRecipe(db: Firestore, id: string, action: string, request: Request, language: Language): Promise<Answer> {
  if (!isLinkToken(id)) return { status: 404, body: goneRecipePage('', language) };
  const recipe = await findSharedRecipe(db, id);
  if (recipe && !action) return { status: 200, body: recipePage(id, recipe, language), cache: 'public, max-age=0, s-maxage=300' };
  if (recipe && action === 'report') return answerReport(db, id, recipe.name, request, language);
  return { status: 404, body: goneRecipePage(id, language) };
}

async function answer(db: Firestore, request: Request, language: Language): Promise<Answer> {
  const [, kind, id = '', ...rest] = request.path.replace(/\/$/, '').split('/');
  const action = rest.join('/');
  if (kind === 'about' && !id) return { status: 200, body: aboutPage(language), cache: 'public, max-age=0, s-maxage=3600' };
  if (kind === 'join' && !action) return answerInvitation(db, id, request, language);
  if (kind === 'l' && !action) return answerList(db, id, language);
  if (kind === 'r' || kind === 'view') return answerRecipe(db, id, action, request, language);
  return { status: 404, body: goneRecipePage('', language) };
}

/** The public pages under /r, /view, /join, /l and /about, see the rewrites in firebase.json. */
export async function servePage(db: Firestore, request: Request, response: Response): Promise<void> {
  const language: Language = languageFromLocale(request.acceptsLanguages()[0]);
  const { status, body, cache = 'no-store' } = await answer(db, request, language);
  response.status(status).set({
    ...securityHeaders,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Language': language,
    'Cache-Control': cache,
    Vary: 'Accept-Language',
  });
  if (!request.path.startsWith('/about')) response.set('X-Robots-Tag', 'noindex');
  response.send(body);
}
