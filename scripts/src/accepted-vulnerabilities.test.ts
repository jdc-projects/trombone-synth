import { describe, expect, it } from 'vitest';

import { accepted, problems, type Accepted } from './accepted-vulnerabilities.ts';

const today = new Date('2027-01-01T00:00:00Z');
const sound: Accepted = {
  id: 'CVE-2026-1',
  purls: ['pkg:apk/alpine/busybox'],
  statement: 'Nothing of ours runs it.',
  expired_at: '2027-01-15',
};

describe('accepted vulnerabilities', () => {
  it('passes a sound entry, and none at all', () => {
    expect(problems([sound], today)).toEqual([]);
    expect(problems([], today)).toEqual([]);
  });

  it('needs an id, purls and a statement', () => {
    expect(problems([{ ...sound, id: undefined, purls: [], statement: ' ' }], today)).toHaveLength(
      3,
    );
  });

  it('fails an expired entry and one expiring more than 30 days ahead', () => {
    expect(problems([{ ...sound, expired_at: '2027-01-01' }], today)).toEqual([
      'CVE-2026-1: has expired; upgrade, or renew it',
    ]);
    expect(problems([{ ...sound, expired_at: '2027-02-01' }], today)).toEqual([
      'CVE-2026-1: expires more than 30 days ahead',
    ]);
    expect(problems([{ ...sound, expired_at: 'soon' }], today)).toEqual([
      'CVE-2026-1: needs an expired_at date',
    ]);
  });

  it('holds the repository’s file to the rules', async () => {
    expect(problems(await accepted(), new Date())).toEqual([]);
  });
});
