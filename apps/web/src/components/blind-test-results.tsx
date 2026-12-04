'use client';

import { useQuery } from '@tanstack/react-query';

import { chanceOverSampled, fetchResults, ListeningRefused, standingName } from '../lib/blind-test';
import { Card, Spinner } from './ui';

/** The API caches the results for this long, so asking more often shows nothing new. */
const REFRESH_MS = 30_000;

/**
 * The standings from every vote. They name sources, never a clip, so they give nothing away to
 * someone about to take the test.
 */
export function BlindTestResults() {
  const results = useQuery({
    queryKey: ['listening-results'],
    queryFn: fetchResults,
    refetchInterval: REFRESH_MS,
  });

  if (results.isPending) {
    return (
      <p className="flex items-center gap-2 text-ink-muted">
        <Spinner /> Reading the votes…
      </p>
    );
  }
  const problem =
    results.error instanceof ListeningRefused
      ? results.error.message
      : 'The results could not be read. Try again in a moment.';
  // A failed refresh keeps the last results on show.
  if (!results.data) return <p role="alert">{problem}</p>;

  const { votes, standings } = results.data;
  if (votes === 0) return <p>No votes yet. Be the first.</p>;

  return (
    <Card className="overflow-x-auto p-4">
      {results.isError && (
        <p role="alert" className="mb-3 text-sm text-ink-muted">
          {problem} These are the last results read.
        </p>
      )}
      <table className="w-full text-left text-sm">
        <caption className="mb-3 text-left text-ink-muted">
          {votes} {votes === 1 ? 'vote' : 'votes'} so far, strongest first.
        </caption>
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="py-2 pr-4 font-semibold">
              Source
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Picked over the sampled trombone
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Likely range
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Head to head
            </th>
            <th scope="col" className="py-2 font-semibold">
              Votes
            </th>
          </tr>
        </thead>
        <tbody>
          {standings.map((standing) => {
            const { chance, range } = chanceOverSampled(standing);
            const sampled = standing.source === 'sampled';
            return (
              <tr
                key={`${standing.source}-${standing.release ?? ''}`}
                className="border-b border-line last:border-0"
              >
                <th scope="row" className="py-2 pr-4 font-medium">
                  {standingName(standing)}
                </th>
                <td className="py-2 pr-4">{sampled ? 'The baseline' : chance}</td>
                <td className="py-2 pr-4">{sampled ? '' : range}</td>
                <td className="py-2 pr-4">
                  {standing.overSampled
                    ? `${String(standing.overSampled.picked)} of ${String(standing.overSampled.of)}`
                    : ''}
                </td>
                <td className="py-2">{standing.votes}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
