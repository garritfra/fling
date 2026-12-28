import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { ListLink, ListShare, SharedRecipe } from '../../schema';
import { recipeFromHtml } from '../../src/modules/recipes/importRecipe';
import { servePage } from '../src/pages';
import { onInviteChange, onListChange, onRecipeChange } from '../src/sharing';

// Without the emulator, this would run against a real project.
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with "npm run test:functions"');

// Its own database in the emulator, because the test files run at the same time.
const app = initializeApp({ projectId: 'demo-fling-pages' });
const db = getFirestore(app);
afterAll(() => deleteApp(app));

const id = 'shared'.padEnd(25, '0');
const link = 'invite'.padEnd(25, '0');
const evil = `</script><script>alert(1)</script>"'&`;
const recipe: SharedRecipe = {
  name: 'Onion soup',
  description: 'From grandma',
  totalTime: 'PT30M',
  servings: 4,
  ingredients: ['500 g onions, chopped', '2 l water', 'salt'],
  steps: ['Chop.', 'Cook.'],
  language: 'en',
};

const recipeRef = db.doc('households/h1/recipes/r1');
const pageRef = db.doc(`sharedRecipes/${id}`);
const ownerRef = pageRef.collection('private').doc('owner');

const android = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/140.0 Mobile';

interface Options {
  method?: string;
  body?: Record<string, unknown>;
  language?: string;
  userAgent?: string;
}

async function request(path: string, { method = 'GET', body, language = 'en-US', userAgent = '' }: Options = {}) {
  const result = { status: 0, headers: {} as Record<string, string>, html: '' };
  const response = {
    status: (code: number) => ((result.status = code), response),
    set: (name: string | Record<string, string>, value?: string) => {
      Object.assign(result.headers, typeof name === 'string' ? { [name]: value } : name);
      return response;
    },
    send: (text: string) => void (result.html = text),
  };
  const req = { path, method, body, acceptsLanguages: () => [language], get: () => userAgent };
  await servePage(db, req as never, response as never);
  return result;
}

async function share(page: SharedRecipe = recipe) {
  await pageRef.set(page);
  await ownerRef.set({ householdId: 'h1', recipeId: 'r1' });
  await recipeRef.set({ name: page.name, share: { id } });
}

/** Changes a document and hands the change to the trigger, like Firestore does. */
async function change(path: string, write: () => Promise<unknown>) {
  const before = await db.doc(path).get();
  await write();
  return { before, after: await db.doc(path).get() };
}

async function stats() {
  const { docs } = await db.collection('stats').get();
  return docs[0]?.data();
}

beforeEach(async () => {
  for (const name of ['households', 'sharedRecipes', 'listLinks', 'invites', 'feedback', 'stats']) await db.recursiveDelete(db.collection(name));
  await share();
});

describe('Page of a recipe', () => {
  it('shows the recipe without revealing the household', async () => {
    const { status, html, headers } = await request(`/r/${id}`);
    expect(status).toBe(200);
    for (const text of ['Onion soup', 'From grandma', '500 g', 'onions', 'Cook.', 'Save in Pudding']) expect(html).toContain(text);
    expect(html).not.toContain('h1/');
    expect(html).toContain('30 min · 4 servings · 3 ingredients');
    expect(headers['Cache-Control']).toContain('s-maxage=300');
    expect(headers['X-Robots-Tag']).toBe('noindex');
  });

  it('is also there under /view', async () => {
    expect((await request(`/view/${id}`)).status).toBe(200);
  });

  it('speaks the language of the reader, but leaves the recipe as it is', async () => {
    const { html } = await request(`/r/${id}`, { language: 'de-AT' });
    expect(html).toContain('In Pudding speichern');
    expect(html).toContain('<html lang="de">');
    expect(html).toContain('30 min · 4 servings · 3 ingredients');
  });

  it('has the amounts for every number of servings', async () => {
    const { html } = await request(`/r/${id}`);
    const amounts = JSON.parse(html.match(/data-amounts="([^"]+)"/)![1].replaceAll('&quot;', '"')) as string[];
    expect(amounts).toHaveLength(12);
    expect(amounts[1]).toBe('250 g');
    expect(amounts[3]).toBe('500 g');
    expect(amounts[7]).toBe('1 kg');
  });

  it('has no buttons for servings that do not fit', async () => {
    for (const servings of [1.5, 200]) {
      await share({ ...recipe, servings });
      expect((await request(`/r/${id}`)).html).not.toContain('id="servings"');
    }
  });

  it('can be imported', async () => {
    const { html } = await request(`/r/${id}`);
    expect(recipeFromHtml(html)).toMatchObject({ name: 'Onion soup', recipeYield: '4', recipeIngredient: recipe.ingredients });
  });

  it('never runs what others wrote', async () => {
    const clean = (await request(`/r/${id}`)).html.match(/<script/g)!.length;
    await share({ ...recipe, name: evil, description: evil, ingredients: [`1 ${evil}`], steps: [evil], source: evil });
    const { html, headers } = await request(`/r/${id}`);
    expect(html.match(/<script/g)).toHaveLength(clean);
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain(`content="${evil}`);
    expect(recipeFromHtml(html).name).toContain('alert(1)');
    expect(headers['Content-Security-Policy']).toContain(`default-src 'none'`);
    expect(headers['Content-Security-Policy']).not.toContain('unsafe');
  });

  it('leads to the website a recipe comes from, but not to other addresses', async () => {
    await share({ ...recipe, steps: [], source: 'https://www.example.org/soup' });
    expect((await request(`/r/${id}`)).html).toContain('href="https://www.example.org/soup"');
    await share({ ...recipe, source: 'javascript:alert(1)' });
    expect((await request(`/r/${id}`)).html).not.toContain('href="javascript:');
  });

  it('is gone once the recipe is no longer shared', async () => {
    await recipeRef.update({ share: { id: 'other' } });
    const { status, html } = await request(`/r/${id}`);
    expect(status).toBe(404);
    expect(html).toContain('no longer shared');
    expect(html).not.toContain('onions');
  });

  it('does not fail on addresses that make no sense', async () => {
    for (const path of ['/r', '/r/', '/r/x', `/r/${id}/x`, `/r/${id}/report/x`, '/r/..%2Fx', `/r/${'9'.repeat(25)}`, '/join/ABC234']) {
      expect((await request(path)).status, path).toBe(404);
    }
  });
});

describe('Reports', () => {
  const report = (text: string) => request(`/r/${id}/report`, { method: 'POST', body: { text, email: 'lia@example.org' } });

  it('of one day are kept together', async () => {
    expect((await request(`/r/${id}/report`)).html).toContain('<form method="post"');
    expect((await report('My recipe')).status).toBe(200);
    await report('Still there');
    const { docs } = await db.collection('feedback').get();
    expect(docs).toHaveLength(1);
    expect(docs[0].data()).toMatchObject({ type: 'report', text: 'My recipe\nlia@example.org\n\nStill there\nlia@example.org' });
    expect(docs[0].get('url')).toContain(`/r/${id}`);
  });

  it('cannot fill up the database', async () => {
    for (let i = 0; i < 5; i++) await report('x'.repeat(5000));
    const { docs } = await db.collection('feedback').get();
    expect(docs).toHaveLength(1);
    expect(docs[0].get('text').length).toBeLessThan(10_001);
  });

  it('need a text and an existing page', async () => {
    expect((await report(' ')).status).toBe(400);
    expect((await request(`/r/${'9'.repeat(25)}/report`, { method: 'POST', body: { text: 'x' } })).status).toBe(404);
    expect((await db.collection('feedback').get()).size).toBe(0);
  });
});

describe('Page of an invitation', () => {
  const invite = (extra: object = {}) =>
    db.doc(`invites/${link}`).set({
      householdId: 'h1',
      createdBy: 'garrit',
      expiresAt: Timestamp.fromMillis(Date.now() + 1e8),
      householdName: 'Home',
      inviterName: 'Garrit',
      ...extra,
    });

  it('says who invites, and offers the app only on Android', async () => {
    await invite();
    const desktop = await request(`/join/${link}`);
    expect(desktop.html).toContain('Garrit invites you to “Home”');
    expect(desktop.html).not.toContain('Join in the app');
    expect(desktop.headers['Cache-Control']).toBe('no-store');
    const phone = await request(`/join/${link}`, { userAgent: android });
    expect(phone.html).toContain(`intent://join/${link}#Intent;scheme=fling;`);
    const builtIn = await request(`/join/${link}`, { userAgent: `${android}; wv)` });
    expect(builtIn.html).not.toContain('intent:');
    expect(builtIn.html).toContain('https://play.google.com/store/apps/details');
  });

  it('says why an invitation does not work', async () => {
    expect((await request(`/join/${link}`)).html).toContain('no longer exists');
    await invite({ usedAt: Timestamp.now() });
    expect((await request(`/join/${link}`)).html).toContain('already been used');
    await invite({ expiresAt: Timestamp.fromMillis(1) });
    const { html } = await request(`/join/${link}`);
    expect(html).toContain('has expired');
    expect(html).toContain('Ask Garrit for a new one.');
    expect(html).not.toContain('Join in the browser');
  });
});

const listRef = db.doc('households/h1/checklists/c1');
const listLinkRef = db.doc(`listLinks/${link}`);

async function shareList({ name = 'Party', ...more }: Partial<ListShare> & { name?: string } = {}) {
  const share: ListShare = { householdId: 'h1', sharedBy: 'garrit', members: { garrit: 'Garrit' }, guests: {}, guestUids: [], link, ...more };
  const linkDoc: ListLink = { householdId: 'h1', checklistId: 'c1', listName: name, inviterName: 'Garrit', guests: [] };
  await listRef.set({ name, share });
  await listLinkRef.set(linkDoc);
}

describe('Page of a list', () => {
  it('says whose list it is and leads on to the web app', async () => {
    await shareList();
    const { status, html, headers } = await request(`/l/${link}`);
    expect(status).toBe(200);
    expect(html).toContain('Garrit shares “Party” with you');
    expect(html).toContain(`<meta http-equiv="refresh" content="0;url=/shared-list/${link}"`);
    expect(headers['X-Robots-Tag']).toBe('noindex');
    expect(headers['Cache-Control']).toBe('no-store');
  });

  it('never runs what others wrote', async () => {
    await shareList({ name: evil });
    const { html } = await request(`/l/${link}`);
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain(`content="${evil}`);
  });

  it('no longer reveals the list once the link is turned off, but still leads on for those who are on it', async () => {
    await shareList();
    await listRef.update({ 'share.link': 'other' });
    const { status, html } = await request(`/l/${link}`);
    expect(status).toBe(404);
    expect(html).not.toContain('Party');
    expect(html).toContain(`url=/shared-list/${link}`);
  });

  it('does not fail on addresses that make no sense', async () => {
    for (const path of ['/l', '/l/x', `/l/${link}/x`, `/l/${'9'.repeat(25)}`]) {
      expect((await request(path)).status, path).toBe(404);
    }
  });
});

describe('When a list changes', () => {
  const params = { householdId: 'h1', checklistId: 'c1' };
  const run = async (write: () => Promise<unknown>) => onListChange(db, await change(listRef.path, write), params);
  const linkData = async () => (await listLinkRef.get()).data() as ListLink | undefined;
  beforeEach(() => shareList());

  it('its link knows the name and who can come back without an account', async () => {
    const guests = {
      tom: { id: 'tom', name: 'Tom', account: false, link },
      mia: { id: 'mia', name: 'Mia', account: true, link },
    };
    await run(() => listRef.update({ name: 'Garden party', 'share.guests': guests, 'share.guestUids': ['tom', 'mia'] }));
    expect(await linkData()).toMatchObject({ listName: 'Garden party', guests: [{ id: 'tom', name: 'Tom' }] });
  });

  it('its link goes when it is turned off or the list is deleted', async () => {
    await run(() => listRef.update({ 'share.link': 'other' }));
    expect(await linkData()).toBeUndefined();
    await shareList();
    await run(() => listRef.delete());
    expect(await linkData()).toBeUndefined();
  });

  it('its link stays if that was undone in the meantime', async () => {
    const removed = await change(listRef.path, () => listRef.delete());
    await shareList();
    await onListChange(db, removed, params);
    expect(await linkData()).toBeDefined();
  });

  it('it cannot take the link of another list along', async () => {
    const other = db.doc('households/h2/checklists/c1');
    await other.set({ name: 'x', share: { link } });
    await onListChange(db, await change(other.path, () => other.delete()), { householdId: 'h2', checklistId: 'c1' });
    expect(await linkData()).toBeDefined();
  });
});

it('The page about Pudding may be found', async () => {
  const { status, headers, html } = await request('/about');
  expect(status).toBe(200);
  expect(headers).not.toHaveProperty('X-Robots-Tag');
  expect(html).not.toContain('noindex');
});

describe('When a recipe changes', () => {
  const params = { householdId: 'h1', recipeId: 'r1' };
  const run = async (write: () => Promise<unknown>) => onRecipeChange(db, await change(recipeRef.path, write), params);
  const exists = async () => (await pageRef.get()).exists || (await ownerRef.get()).exists;

  it('its page goes with the link or the recipe', async () => {
    await run(() => recipeRef.update({ share: null }));
    expect(await exists()).toBe(false);
    await share();
    await run(() => recipeRef.delete());
    expect(await exists()).toBe(false);
  });

  it('its page stays if nothing changed or it was shared again', async () => {
    await run(() => recipeRef.update({ name: 'Soup' }));
    expect(await exists()).toBe(true);
    const removed = await change(recipeRef.path, () => recipeRef.update({ share: null }));
    await share();
    await onRecipeChange(db, removed, params);
    expect(await exists()).toBe(true);
  });

  it('it cannot take the page of another recipe along', async () => {
    const other = db.doc('households/h2/recipes/r1');
    await other.set({ share: { id } });
    await onRecipeChange(db, await change(other.path, () => other.delete()), { householdId: 'h2', recipeId: 'r1' });
    expect(await exists()).toBe(true);
  });

  it('new links and saved recipes are counted', async () => {
    await run(() => recipeRef.update({ share: null }));
    await run(() => recipeRef.update({ share: { id: 'new' } }));
    await run(() => recipeRef.update({ share: { id: 'new', sharedAt: 1 } }));
    const copy = db.doc('households/h1/recipes/r2');
    await onRecipeChange(db, await change(copy.path, () => copy.set({ fromLink: true })), { householdId: 'h1', recipeId: 'r2' });
    expect(await stats()).toEqual({ linksCreated: 1, recipesSaved: 1 });
  });
});

it('Of an invitation, only the link or code that was used is counted', async () => {
  await db.doc('households/h1').set({ inviteCode: link });
  for (const code of [link, 'ABC234']) {
    const ref = db.doc(`invites/${code}`);
    await ref.set({ householdId: 'h1' });
    await onInviteChange(db, code, await change(ref.path, () => ref.update({ usedAt: Timestamp.now() })));
  }
  expect(await stats()).toEqual({ invitationsUsed: 1 });
});
