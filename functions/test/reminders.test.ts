import { deleteApp, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { dayToRemind, daysToRemind, reminders } from '../src/reminders';

// Without the emulator, this would run against a real project.
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with "npm run test:functions"');

// A project of its own, because the other tests run at the same time and also delete all households.
const app = initializeApp({ projectId: 'demo-reminders' }, 'reminders');
const db = getFirestore(app);
afterAll(() => deleteApp(app));

/** 8 o'clock in Berlin in winter. */
const MORNING = new Date('2027-01-08T07:00:00Z');
const TODAY = '2027-01-08';

let created = 0;
const entry = (id: string, more: object = {}, household = 'r1') =>
  db.doc(`households/${household}/checklistItems/${id}`).set({
    checklistId: 'todo',
    text: id,
    dueOn: TODAY,
    checkedAt: null,
    createdAt: Timestamp.fromMillis(++created),
    createdBy: 'p1',
    ...more,
  });
const device = (uid: string, token: string, more: object = {}) =>
  db.doc(`users/${uid}/devices/${token}`).set({ language: 'en', timeZone: 'Europe/Berlin', ...more });
const sent = async (now = MORNING) =>
  (await reminders(db, now))
    .map(({ token, notification }) => `${token} | ${notification!.title} | ${notification!.body}`)
    .sort();

beforeEach(async () => {
  await Promise.all(['households', 'users'].map((name) => db.recursiveDelete(db.collection(name))));
  await db.doc('households/r1').set({ name: 'Home', memberUids: ['garrit', 'lia'] });
  await db.doc('households/r1/checklists/todo').set({ name: 'To do' });
  await device('garrit', 'garrit-phone');
  await device('lia', 'lia-phone', { language: 'de' });
});

describe('Reminders', () => {
  it('go to everyone in the household, in their language', async () => {
    await entry('Return the parcel');
    await entry('Call the landlord');
    expect(await sent()).toEqual([
      'garrit-phone | To do | Due today: Call the landlord and Return the parcel',
      'lia-phone | To do | Heute fällig: Call the landlord und Return the parcel',
    ]);
  });

  it('leave out what is done, due on another day or has no date', async () => {
    await entry('done', { checkedAt: Timestamp.now() });
    await entry('yesterday', { dueOn: '2027-01-07' });
    await entry('tomorrow', { dueOn: '2027-01-09' });
    await db.doc('households/r1/checklistItems/none').set({ checklistId: 'todo', text: 'none', createdAt: Timestamp.now() });
    await entry('deleted list', { checklistId: 'gone' });
    expect(await sent()).toEqual([]);
  });

  it('are separate for each list, and lead to it', async () => {
    await db.doc('households/r1/checklists/party').set({ name: 'Party' });
    await entry('Return the parcel');
    await entry('Buy balloons', { checklistId: 'party' });
    const messages = (await reminders(db, MORNING)).filter(({ token }) => token === 'garrit-phone');
    expect(messages.map(({ data }) => data)).toEqual(
      expect.arrayContaining([
        { uid: 'garrit', checklistId: 'todo' },
        { uid: 'garrit', checklistId: 'party' },
      ]),
    );
    expect(messages).toHaveLength(2);
  });

  it('go to the guests of a shared list, but not to those who have left, and never name the household', async () => {
    const share = { guestUids: ['tom'], guests: { tom: {}, mia: {} } };
    await db.doc('households/r1/checklists/party').set({ name: 'Party', share });
    await device('tom', 'tom-phone');
    await device('mia', 'mia-phone');
    await entry('Bring a salad', { checklistId: 'party' });
    await entry('Return the parcel');
    expect((await sent()).filter((line) => /^(tom|mia)/.test(line))).toEqual(['tom-phone | Party | Due today: Bring a salad']);
    expect(JSON.stringify(await reminders(db, MORNING))).not.toContain('Home');
  });

  it('come at 8 in the time zone of each device', async () => {
    await entry('Return the parcel');
    await device('garrit', 'garrit-tablet', { timeZone: 'America/New_York' });
    await device('lia', 'lia-old-version', { timeZone: null });
    await device('lia', 'lia-broken', { timeZone: 'Mars/Olympus' });
    const tokensAt = async (time: string) => (await reminders(db, new Date(time))).map(({ token }) => token).sort();
    expect(await tokensAt('2027-01-08T06:00:00Z')).toEqual([]);
    expect(await tokensAt('2027-01-08T07:00:00Z')).toEqual(['garrit-phone', 'lia-phone']);
    expect(await tokensAt('2027-01-08T08:00:00Z')).toEqual([]);
    expect(await tokensAt('2027-01-08T13:00:00Z')).toEqual(['garrit-tablet']);
  });
});

describe('The hour of the reminder', () => {
  it('comes exactly once a day in every time zone, also with half hours and when the clocks change', () => {
    const zones = ['Europe/Berlin', 'Asia/Kolkata', 'Asia/Kathmandu', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/New_York'];
    for (const zone of zones) {
      const days: string[] = [];
      // The clocks change on March 14 in New York and on March 28 in Berlin.
      for (let time = Date.UTC(2027, 2, 10); time < Date.UTC(2027, 3, 1); time += 3600_000) {
        const now = new Date(time);
        const day = dayToRemind(now, zone);
        if (!day) continue;
        days.push(day);
        // Otherwise the entries would not be found.
        expect(daysToRemind(now)).toContain(day);
      }
      expect(new Set(days).size).toBe(days.length);
      expect(days.length).toBeGreaterThanOrEqual(21);
    }
  });
});
