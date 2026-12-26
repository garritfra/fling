import { describe, expect, it } from 'vitest';
import { NoResponseError, serverErrorText, serverProblem } from '../../src/lib/serverErrors';

describe('serverProblem', () => {
  it.each([
    ['unavailable', 'offline'],
    ['permission-denied', 'denied'],
    ['unauthenticated', 'denied'],
    ['resource-exhausted', 'overloaded'],
    ['internal', 'unexpected'],
  ])('%s means %s, on Android and in the browser', (code, problem) => {
    expect(serverProblem({ code: `firestore/${code}` })).toBe(problem);
    expect(serverProblem({ code })).toBe(problem);
  });

  it('takes a missing answer for a missing connection', () => {
    expect(serverProblem(new NoResponseError())).toBe('offline');
  });
});

describe('serverErrorText', () => {
  it('only blames the connection if it is the reason', () => {
    expect(serverErrorText({ code: 'unavailable' })).toContain('Check your internet connection');
    expect(serverErrorText({ code: 'permission-denied' })).not.toContain('connection');
  });

  it('includes an error that nobody expected', () => {
    expect(serverErrorText(new TypeError('parent.doc is not a function'))).toContain('parent.doc is not a function');
    expect(serverErrorText(null)).toContain('null');
  });
});
