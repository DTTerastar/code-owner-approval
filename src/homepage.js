export const homepage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>TerastarLabs OwnerGate — Code owner approval</title>
  <meta name="description" content="Code owner approval that doesn't make you review your own work. A GitHub App powered by your CODEOWNERS file.">
  <style>
    :root { color-scheme: dark; font-family: system-ui, sans-serif; color: #edf2fb; background: #101722; }
    * { box-sizing: border-box; }
    body { margin: 0; line-height: 1.65; }
    main { max-width: 900px; margin: auto; padding: 48px 24px 64px; }
    header { display: flex; justify-content: space-between; gap: 24px; align-items: center; margin-bottom: 72px; }
    a { color: #a5c7ff; text-underline-offset: 4px; }
    .brand { font-weight: 700; color: #edf2fb; text-decoration: none; }
    .eyebrow { color: #9cb0cf; font-size: 1rem; margin-bottom: 16px; }
    h1 { font-size: clamp(2.3rem, 6vw, 4rem); line-height: 1.12; letter-spacing: -.04em; max-width: 780px; margin: 0 0 24px; }
    .intro { font-size: 1.2rem; color: #bfccdf; max-width: 660px; }
    .actions { display: flex; flex-wrap: wrap; gap: 24px; align-items: center; margin: 32px 0 60px; }
    .button { background: #a5c7ff; color: #101722; border-radius: 8px; padding: 12px 20px; text-decoration: none; font-weight: 700; }
    .installed { border: 1px solid #557caf; border-radius: 12px; background: #17273b; padding: 24px; margin-bottom: 48px; }
    .installed p:last-child { margin-bottom: 0; }
    section { border-top: 1px solid #334055; padding-top: 24px; margin-top: 32px; }
    h2 { font-size: 1.4rem; margin: 0 0 16px; }
    li { margin-bottom: 10px; }
    code { background: #202d40; border-radius: 4px; padding: 2px 5px; font-size: .95em; overflow-wrap: anywhere; }
    p, li { color: #bfccdf; }
    footer { margin-top: 48px; color: #9cb0cf; }
    a:focus-visible { outline: 3px solid #fff; outline-offset: 5px; }
    @media (max-width: 540px) { header { margin-bottom: 48px; align-items: start; } main { padding-top: 28px; } }
  </style>
</head>
<body>
<main>
  <header><a class="brand" href="/">TerastarLabs OwnerGate</a><a href="https://github.com/TerastarLabs/ownergate">Source &amp; docs</a></header>
  <!-- installation -->
  <div class="eyebrow">A GitHub App for CODEOWNERS</div>
  <h1>Code owner approval that doesn't make you review your own work.</h1>
  <p class="intro">Keep ownership checks. Skip the extra reviewer on files you own. OwnerGate sets a <code>Code owner approval</code> status on your pull requests, using your repository's CODEOWNERS file.</p>
  <div class="actions"><a class="button" href="https://github.com/apps/terastarlabs-ownergate/installations/new">Install on GitHub</a><a href="https://github.com/TerastarLabs/ownergate#add-a-repo">Read the setup guide</a></div>
  <section>
    <h2>Your ownership rules, applied per file.</h2>
    <ul>
      <li>Each changed file needs approval from one of its owners. The last matching CODEOWNERS rule wins.</li>
      <li>Your own files need no second reviewer on your pull requests. Users and <code>@org/team</code> owners are supported.</li>
      <li>An approval lapses only when the files it covers change. An owner's changes-requested review blocks approval.</li>
    </ul>
    <p>Need more control? Add comments GitHub ignores: <code>#: require 2</code>, <code>#: require each</code>, or <code>#: trust @dependabot[bot]</code> for verified, signed commits by a trusted author.</p>
  </section>
  <section>
    <h2>Three steps to get started.</h2>
    <ol>
      <li>Install OwnerGate on your chosen repositories.</li>
      <li>Add a CODEOWNERS file to the default branch.</li>
      <li>Require <code>Code owner approval</code> in your ruleset, selecting this app as its source.</li>
    </ol>
    <p>No workflow files or repository secrets needed. The <a href="https://github.com/TerastarLabs/ownergate#add-a-repo">setup guide</a> covers existing review requirements and pull requests.</p>
  </section>
  <section id="status-help">
    <h2>Waiting for a status?</h2>
    <p><strong>Expected</strong> means GitHub has no result from OwnerGate for this commit. Confirm the app has access and CODEOWNERS exists on the PR's base branch, then close and reopen the PR to trigger an evaluation.</p>
    <p><strong>Pending</strong> means an evaluation started. If it stays pending, or shows an error, ask the app maintainer to inspect the webhook delivery in the app's Advanced settings and redeliver it after fixing the problem. OwnerGate cannot publish a result if GitHub cannot deliver the webhook or the app cannot authenticate.</p>
    <p>A failure that asks for an owner's approval is a completed evaluation: request the review described by the status. <a href="https://github.com/TerastarLabs/ownergate#troubleshooting">More troubleshooting help</a>.</p>
  </section>
  <footer>Reads pull requests, repository contents and organization members; writes commit statuses. Never runs your code or stores repository data. <a href="https://github.com/TerastarLabs/ownergate">Open source on GitHub.</a></footer>
</main>
</body>
</html>`;

export function renderHomepage(url) {
  const installed = url.searchParams.get('setup_action') === 'install'
    && /^\d+$/.test(url.searchParams.get('installation_id') || '');
  return homepage.replace('<!-- installation -->', installed ? `
  <aside class="installed" aria-labelledby="installed-title">
    <h2 id="installed-title">OwnerGate installed. Finish setting up your repositories.</h2>
    <p>Installation gives the app access. Complete these steps for each repository you want to protect:</p>
    <ol>
      <li>Add or confirm a CODEOWNERS file on the default branch.</li>
      <li>In your ruleset or branch protection, require <code>Code owner approval</code> and select <strong>TerastarLabs OwnerGate</strong> as its source. Turn off <strong>Require review from Code Owners</strong> and set required review approvals to 0 if OwnerGate should be the only review gate.</li>
      <li>Open a pull request, or close and reopen an existing one, to trigger the first status. Find it in the checks summary on the Conversation tab.</li>
    </ol>
    <p>Installation does not configure repository rules automatically. <a href="https://github.com/TerastarLabs/ownergate#add-a-repo">Read the setup guide</a> for details.</p>
  </aside>` : '');
}
