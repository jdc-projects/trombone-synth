# Deployment checks

## Context

Every push to `trunk` deploys; nothing here is needed to release. Use this to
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

Check the [listening test](../specs/architecture/listening-test.md#building-it)'s pool job, which
each deploy starts and does not wait for, and read its log:

```bash
kubectl -n trombone-synth get jobs -l app=trombone-synth-listening-pool
kubectl -n trombone-synth logs job/<job name>
```

If it failed (the `KubeJobFailed` alert), fix the cause, then delete the failed job, which clears
the alert, and re-run the deploy above: OpenTofu creates the job again under the same name. It
builds only what is missing and renders nothing already kept:

```bash
kubectl -n trombone-synth delete job <job name>
gh workflow run deploy.yml --ref trunk
```

Send a test error from the API and from the browser to Sentry:

```bash
kubectl -n trombone-synth exec deploy/trombone-synth-api -- node --input-type=module -e "
  import { captureException, flush, startObservability } from '@trombone-synth/observability';
  startObservability('api');
  captureException(new Error('Deployment check: api'));
  console.log(await flush(5000));"
```

For the browser, open the app, then in the console:

```js
setTimeout(() => {
  throw new Error('Deployment check: browser');
});
```

Load test the deployment (keep it short: the edge bans clients that hammer it):

```bash
cd tests/artillery
BASIC_AUTH=$(printf '%s:%s' "$BASIC_AUTH_USERNAME" "$BASIC_AUTH_PASSWORD" | base64) \
  npx artillery run -e deployed --target https://trombone-synth.<base domain> smoke.yml
```

## Validation

- The pool job: `Complete`, its log ending `Built pool <key>` or `Pool <key> is already built`.
- Sentry: both deployment checks in the `trombone-synth` project, one tagged `component:api` and
  one `component:browser`.
- Grafana: the Trombone Synth dashboard (folder `trombone-synth`) shows requests and logs.
- Grafana Explore, Tempo: `{resource.k8s.namespace.name="trombone-synth"}` returns traces.
- Sentry, Traces in the `trombone-synth` project: the same requests, named by route.

Browser errors reach Sentry only from countries its own route allows.
