# TerastarLabs OwnerGate

**Code owner approval that doesn't make you review your own work.**

OwnerGate is a GitHub App hosted on Cloudflare Workers. It reads your CODEOWNERS file and publishes a **Code owner approval** commit status on pull requests. Files you own need no second reviewer on your own PRs; changes to other owners' files still need their approval.

[Install the app](https://github.com/apps/terastarlabs-ownergate/installations/new) · [Product and setup](https://ownergate.terastar.net/) · [Source](https://github.com/TerastarLabs/ownergate)

Repositories using the hosted app need no workflow files, webhook configuration, or repository secrets. The app uses a single shared webhook and never runs code from a pull request or stores repository data.

## Add a repo

1. **Install [TerastarLabs OwnerGate](https://github.com/apps/terastarlabs-ownergate/installations/new)** on the account and select the repositories to protect. Private repositories are supported; enforcement depends on your GitHub plan.
2. **Add or confirm CODEOWNERS on the default branch.** For example, `.github/CODEOWNERS` containing `* @your-login`. Without CODEOWNERS, the app publishes no status.
3. **Require the app's status.** In the default branch's ruleset or branch protection, require **Code owner approval**, selecting **TerastarLabs OwnerGate** as the source. If the status is not yet available to select, open or reopen a PR first. Turn off **Require review from Code Owners** and set required review approvals to 0 if OwnerGate should be the only review gate; other review requirements remain independent.
4. **Open a PR**, or close and reopen an existing one, to trigger evaluation. Find **Code owner approval** in the checks summary near the merge button on the **Conversation** tab. It is a commit status, with no separate check run or logs in the Checks tab.

The post-install page shows this checklist. **Installation does not create CODEOWNERS or configure repository rules automatically.**

### Moving from the old GitHub Action

Install and configure the app before removing the old approval gate. Preserve or add CODEOWNERS, then delete the legacy `code-owner-approval.yml` / `code-owner-review.yml` workflow (or the equivalent job in another workflow). Replace required checks from that workflow with **Code owner approval** sourced from **TerastarLabs OwnerGate**. Keep unrelated CI jobs and checks.

The app replaces the old `pull_request_target` action. No repository-level webhook is needed.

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

## Host your own instance

The public hosted instance is at **https://ownergate.terastar.net/**, with its webhook at **https://ownergate.terastar.net/webhook**. To run a separate instance:

1. [Register a GitHub App](https://github.com/settings/apps/new):
   - Homepage and optional post-install Setup URL: your Worker's root URL.
   - Webhook URL: your Worker's `/webhook` URL (use a placeholder until deployed), with a random webhook secret generated using `openssl rand -hex 32` and saved outside the repository.
   - Repository permissions: **Commit statuses** read and write, **Pull requests** read, **Contents** read.
   - Organization permissions: **Members** read, to resolve teams.
   - Events: **Pull request** and **Pull request review**.
   - Leave OAuth callback, installation user authorization, and device flow disabled.
   - Where it can be installed: **Any account** if your repos span more than one user or organization. Others could then install it too, and their events would use your Worker.
2. Generate a private key and convert it to PKCS#8, which WebCrypto needs. Keep both files outside the repository with permissions restricted to your user:
   ```bash
   openssl pkcs8 -topk8 -nocrypt -in downloaded.pem -out app.pkcs8.pem
   ```
3. Run `npx wrangler@4 login` and edit `wrangler.jsonc` with **your** account ID, Worker name, and custom domain. The checked-in configuration targets TerastarLabs; replace it for a separate instance. The custom domain must be in the same Cloudflare account. Alternatively, remove `routes` and enable `workers_dev` to use a `workers.dev` URL. Update the app/install/documentation links in `src/homepage.js` for your instance.
4. Deploy and set all three Worker secrets. `APP_ID` is the numeric GitHub App ID; `PRIVATE_KEY` is the PKCS#8 PEM; `WEBHOOK_SECRET` must match the app's webhook secret:
   ```bash
   npm run deploy
   npx wrangler@4 secret put APP_ID
   npx wrangler@4 secret put PRIVATE_KEY < app.pkcs8.pem
   npx wrangler@4 secret put WEBHOOK_SECRET
   ```

5. Set the app's webhook URL to your deployed `/webhook` endpoint, with SSL verification enabled. Install on a test repository, complete [Add a repo](#add-a-repo), and confirm a real delivery returns HTTP 200 in the app's **Advanced** settings.

Never commit keys, webhook secrets, or local credential files. Retain a secured backup or remove local key files after storing them in Cloudflare, according to your backup policy.

A small PR takes about a dozen API calls, but large PRs, many open PRs and many teams take more. Account for your Workers plan's subrequest limit when evaluating large deliveries.

Set a `STATUS_CONTEXT` variable to change the status name.

## Limits

- Requiring the status from the App is what stops a collaborator's own workflow from forging it. Without that source selected, anyone with write access can.
- A status belongs to a commit. When open PRs share a head commit, the strictest result is published, but a new PR shows the earlier status until its delivery is handled.
- There is no scheduled re-check. If a delivery fails, redeliver it from the App's **Advanced** page. CODEOWNERS and team membership changes apply at a PR's next push or review.
- PRs with more files than GitHub's API lists fail.
- Team rules require the installation's organization-members read permission and access to the named team. Trust rules fail closed when GitHub's commit identity or signature verification does not match.

## Troubleshooting

- **No status:** confirm the app is installed for this repository and CODEOWNERS exists on the PR's base branch, then reopen the PR. Check the app's **Advanced** page for failed webhook deliveries.
- **Pending or error:** the app publishes a pending status once it finds CODEOWNERS, then a verdict. Evaluation errors publish an error status when GitHub is reachable. The status's **Details** link explains retry steps. If a delivery never arrives, authentication fails, or the Worker stops before it can publish, GitHub may still show Expected or Pending; the maintainer must inspect and redeliver the failed webhook.
- **Status passes but merging is blocked:** inspect the ruleset's selected source and any independent review or CI requirements.
- **Delivery failed:** fix the deployment, credentials, or API limit issue, then redeliver from **Advanced**. There is no automatic scheduled retry.
- **Newly installed app, existing PR:** installation alone does not evaluate old PRs; close and reopen them.

## Development

Use Node.js 24 or later. There are no runtime package dependencies.

```bash
npm test
npx wrangler@4 deploy --dry-run
```

`src/index.js` handles the landing page and signed webhook deliveries; `src/homepage.js` contains the product and post-install page; `src/codeowners.js`, `src/decide.js`, and `src/evaluate.js` implement ownership and review evaluation. Tests fake GitHub; passing tests do not replace live verification of review, team, and trusted-bot behavior.
