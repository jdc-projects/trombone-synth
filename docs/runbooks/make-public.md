# Make the repository public

## Context

The repository goes public for submission ([decision](../decisions/0001-repository-visibility.md)).
CI runs on the organisation's self-hosted runners inside the home network, so an outside
contributor's pull request must not run there unapproved, and `trunk` deploys on every push
without running the gates again, so only tested pull requests may reach it. GitHub offers branch
rules and fork approval only once the repository is public: apply them straight after the change.
Every step is safe to repeat.

## Execution

### Before

1. Audit what becomes public:
   - `npm run security:gitleaks` and `npm run security:zizmor` find nothing.
   - Files ever committed, including deleted ones, are ours or licensed for redistribution:
     `git log --all --diff-filter=A --name-only --format= | sort -u`. The sound bank's licence is
     kept beside it; Philharmonia samples are never committed.
   - Release assets (`gh release list`) hold weights and run metadata, no samples.
   - Commits carry the author's name and email (`git log --format='%an <%ae>' | sort -u`).
2. Allow public repositories in the runner group that serves this repository (Organisation →
   Settings → Actions → Runner groups), or CI and deploys queue forever once it is public.
3. Repository settings:

   ```bash
   repo=jdc-projects/trombone-synth
   gh api -X PUT "repos/$repo/actions/permissions" -F enabled=true -f allowed_actions=all \
     -F sha_pinning_required=true
   gh api -X PATCH "repos/$repo" -F allow_update_branch=true -F delete_branch_on_merge=true
   ```

### Change

4. With the author's confirmation:

   ```bash
   gh repo edit "$repo" --visibility public --accept-visibility-change-consequences
   ```

### Straight after

5. Every outside contributor's workflow run waits for approval:

   ```bash
   gh api -X PUT "repos/$repo/actions/permissions/fork-pr-contributor-approval" \
     -f approval_policy=all_external_contributors
   ```

6. Protect `trunk` with the [ruleset](../../.github/rulesets/trunk.json): changes only by squashed
   pull request, which must pass CI and be up to date with `trunk`; no force pushes or deletion;
   nobody bypasses it. Create it, or update it after changing the file:

   ```bash
   id=$(gh api "repos/$repo/rulesets" --jq '.[] | select(.name == "trunk") | .id')
   if [ -n "$id" ]; then
     gh api -X PUT "repos/$repo/rulesets/$id" --input .github/rulesets/trunk.json
   else
     gh api -X POST "repos/$repo/rulesets" --input .github/rulesets/trunk.json
   fi
   ```

## Validation

- `gh repo view "$repo" --json visibility` is `PUBLIC`.
- `gh api "repos/$repo/actions/permissions/fork-pr-contributor-approval"` is
  `all_external_contributors`.
- `gh api "repos/$repo/rules/branches/trunk" --jq '.[].type'` lists `deletion`,
  `non_fast_forward`, `pull_request` and `required_status_checks`.
- A push straight to `trunk` is refused.
- A pull request that is behind `trunk` shows "This branch is out-of-date" and cannot merge until
  it is updated and CI passes again.
- A CI run starts on the next pull request: the runners accept the public repository.
