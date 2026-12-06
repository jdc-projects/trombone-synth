/**
 * What Kubernetes probes ask, on a path of its own so their requests are not traced
 * (`@trombone-synth/observability`): the web server is up if it answers.
 */
export function GET(): Response {
  return new Response('ok');
}
