# Code owner approval

A required status check that works like GitHub's **Require review from Code Owners**, except a code owner's own pull request doesn't need a second reviewer.

GitHub has no setting for this ([community#9636](https://github.com/orgs/community/discussions/9636)). If you're the only code owner, every PR you open needs an admin bypass to merge.

## What it checks

The `Code owner approval` status on a PR's head commit. It follows GitHub's code owner rules:

- CODEOWNERS is read from the base branch (`.github/CODEOWNERS`, `CODEOWNERS` or `docs/CODEOWNERS`, whichever comes first).
- For each changed file the last matching pattern wins. A rename counts as both paths.
- Any one listed owner of a file is enough. Unowned files need no approval.
- Owners can be users or `@org/team`. Email owners can't be matched to a reviewer, so their files can't be approved.

With these differences:

- **Your own files need no review.** An author who owns a file counts as its approval.
- **Approvals lapse per file.** An approval stays valid for a file until the PR changes that file differently, even after a force push. If GitHub can't list a comparison in full (300 files), the approval lapses.
- A changes-requested review from an owner of any changed file blocks.
- A change to CODEOWNERS always needs an owner, even if no pattern matches it.

## Extensions

Lines starting `#:` apply to the next rule only. GitHub reads them as comments, so the file stays a valid CODEOWNERS.

```
#: require 2
/infra/            @org/platform

#: require each
/db/               @org/security @org/dba

#: trust @dependabot[bot]
package-lock.json  @DTTerastar
```

| Directive | Meaning |
|---|---|
| `#: require N` | N different owners must approve. An owning author counts as one. |
| `#: require each` | Every listed owner needs an approval: one person from each team. |
| `#: trust @login …` | PRs by these authors need no approval for these files, **only if every commit is signature-verified, authored by them, and committed by them or by GitHub**. Never applies to CODEOWNERS itself. |

A misspelled or misplaced directive fails the check and names the line. The file is read from the base branch, so fixing a broken one takes an admin bypass.

It's a GitHub App backed by a small Cloudflare Worker. Nothing runs in GitHub Actions, so the [default policy blocking `pull_request_target`](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target#how-the-default-policy-works) doesn't affect it, and repos need no workflow files. It stores nothing and never runs code from a PR.

## Deploy

1. [Register a GitHub App](https://github.com/settings/apps/new):
   - Webhook URL: the Worker's URL (use a placeholder until step 3), with a random webhook secret.
   - Repository permissions: **Commit statuses** read and write, **Pull requests** read, **Contents** read.
   - Organization permissions: **Members** read, to resolve teams.
   - Events: **Pull request** and **Pull request review**.
   - Where it can be installed: **Any account** if your repos span more than one user or organization. Others could then install it too, and their events would use your Worker.
2. Generate a private key and convert it to PKCS#8, which WebCrypto needs:
   ```bash
   openssl pkcs8 -topk8 -nocrypt -in downloaded.pem -out app.pkcs8.pem
   ```
3. Deploy, set the secrets, and put the Worker's URL in the App's settings:
   ```bash
   npm run deploy
   npx wrangler@4 secret put APP_ID
   npx wrangler@4 secret put PRIVATE_KEY < app.pkcs8.pem
   npx wrangler@4 secret put WEBHOOK_SECRET
   ```

A small PR takes about a dozen API calls, but large PRs, many open PRs and many teams take more. The free Workers plan allows 50 [subrequests](https://developers.cloudflare.com/workers/platform/limits/) per delivery, the paid plan 10,000.

Set a `STATUS_CONTEXT` variable to change the status name.

## Add a repo

1. Install the App on the repo. Private repos work too, but GitHub only enforces required checks on them with a paid plan (Pro, Team or Enterprise).
2. Have a CODEOWNERS file. Without one, no status is set.
3. In the ruleset or branch protection for the default branch, require **Code owner approval** and select the App as its source. Turn off **Require review from Code Owners** and set required approvals to 0.
4. Close and reopen any PR that was already open, so it gets a status.
5. Delete the old `code-owner-approval.yml` and `code-owner-review.yml` workflows, if present.

## Limits

- Requiring the status from the App is what stops a collaborator's own workflow from forging it. Without that source selected, anyone with write access can.
- A status belongs to a commit. When open PRs share a head commit, the strictest result is published, but a new PR shows the earlier status until its delivery is handled.
- There is no scheduled re-check. If a delivery fails, redeliver it from the App's **Advanced** page. CODEOWNERS and team membership changes apply at a PR's next push or review.
- PRs with more files than GitHub's API lists fail.

## Development

```bash
npm test
```
