/**
 * Versions pinned where Dependabot cannot update them (docs/specs/development/workflow.md#dependency-updates).
 * Each records when someone last confirmed it is the latest stable release; the weekly check
 * (`npm run pins`, .github/workflows/pins.yml) fails once one has gone unconfirmed too long.
 *
 * To confirm one: update it everywhere listed if a newer release exists, then set `checked` to
 * today.
 */

export interface Pin {
  what: string;
  /** Every file the version appears in; they move together. */
  files: string[];
  /** Where in those files, when it isn't plain. */
  note?: string;
  /** ISO date it was last confirmed current. */
  checked: string;
}

/** How long a pin may go unconfirmed. */
export const MAX_AGE_DAYS = 90;

export const PINS: Pin[] = [
  {
    what: 'Node.js major',
    files: ['.nvmrc', 'package.json', 'apps/api/Dockerfile', 'apps/web/Dockerfile'],
    note: 'engines, and @types/node in each package.json; packageManager names the npm the latest release bundles. engines also sets the oldest safe release, and the Dockerfiles name an exact release that Dependabot moves',
    checked: '2026-12-18',
  },
  {
    what: 'Python minor',
    files: ['apps/model/.python-version', 'apps/model/pyproject.toml', 'apps/model/Dockerfile'],
    note: "requires-python, and the Dockerfile's base image and site-packages path",
    checked: '2026-12-08',
  },
  {
    what: 'uv in CI and on the training pod',
    files: ['.github/actions/setup/action.yml', 'apps/model/pod/train.sh'],
    note: "the same version as apps/model/Dockerfile's uv stage, which Dependabot updates; a test fails until they match",
    checked: '2026-12-08',
  },
  {
    what: 'OpenTofu CLI',
    files: ['.github/workflows/ci.yml', '.github/workflows/deploy.yml'],
    checked: '2026-12-08',
  },
  {
    what: 'Opengrep binary and rules',
    files: ['scripts/src/tool.ts'],
    checked: '2026-12-08',
  },
  {
    what: 'Homelab OpenTofu modules',
    files: [
      'infra/iac/database.tf',
      'infra/iac/ingress.tf',
      'infra/iac/observability.tf',
      'infra/iac/storage.tf',
      'infra/iac/valkey.tf',
    ],
    note: 'the commit in each module source',
    checked: '2026-12-21',
  },
];

const DAY = 24 * 60 * 60 * 1000;

/** The pins last confirmed more than `maxDays` before `today`, with how many days ago. */
export function stale(pins: Pin[], today: Date, maxDays = MAX_AGE_DAYS): [Pin, number][] {
  return pins
    .map((pin): [Pin, number] => {
      const checked = Date.parse(pin.checked);
      if (Number.isNaN(checked)) throw new Error(`${pin.what}: "${pin.checked}" is not a date`);
      return [pin, Math.floor((today.getTime() - checked) / DAY)];
    })
    .filter(([, days]) => days > maxDays);
}

if (import.meta.main) {
  const old = stale(PINS, new Date());
  for (const [pin, days] of old) {
    const where = [pin.files.join(', '), pin.note].filter(Boolean).join('; ');
    console.log(`${pin.what}: last confirmed ${days.toString()} days ago (${where})`);
  }
  if (old.length > 0) {
    console.log(
      'Confirm each is the latest stable release, then update `checked` in scripts/src/pins.ts.',
    );
    process.exit(1);
  }
  console.log(`Every manual pin was confirmed within ${MAX_AGE_DAYS.toString()} days.`);
}
