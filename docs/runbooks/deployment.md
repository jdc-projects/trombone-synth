# Deployment checks

## Context

Deploys are automatic once CI passes on `trunk`; nothing here is needed to release. Use this to
confirm that monitoring works, or to re-run a deploy.

## Execution

Re-run the deploy of the current `trunk`:

```bash
gh workflow run deploy.yml --ref trunk
```

If a deploy was killed during `apply` and later ones report the state as locked, take the lock ID
from the error and release it (only when no deploy is running):

```bash
tofu -chdir=infra/iac init && tofu -chdir=infra/iac force-unlock <lock id>
```

Send a test error from each app to Sentry:

```bash
kubectl -n trombone-synth exec deploy/trombone-synth-api -- node --input-type=module -e "
  import * as Sentry from '@sentry/node';
  Sentry.init({ dsn: process.env.SENTRY_DSN });
  Sentry.captureException(new Error('Deployment check: api'));
  console.log(await Sentry.flush(5000));"
```

For the browser, open the app, then in the console:

```js
setTimeout(() => {
  throw new Error('Deployment check: web');
});
```

Load test the deployment (keep it short: the edge bans clients that hammer it):

```bash
cd tests/artillery
BASIC_AUTH=$(printf '%s:%s' "$BASIC_AUTH_USERNAME" "$BASIC_AUTH_PASSWORD" | base64) \
  npx artillery run -e deployed --target https://trombone-synth.<base domain> smoke.yml
```

## Validation

- Sentry: an issue in `trombone-synth-api` and one in `trombone-synth-web`.
- Grafana: the Trombone Synth dashboard (folder `trombone-synth`) shows requests and logs.
- Grafana Explore, Tempo: `{resource.k8s.namespace.name="trombone-synth"}` returns traces.

Browser errors reach Sentry only from countries its own route allows.
