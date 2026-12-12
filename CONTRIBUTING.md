# Contributing to Ottimo

## Audit engine changes

Treat src/audit-engine as a bounded subsystem.

- Keep browser collection separate from rule interpretation.
- Record evidence before creating findings.
- Never turn an unavailable measurement into a guessed value.
- Keep React components unaware of Playwright, Chromium and Node-only APIs.
- Add unit coverage for pure rule and security behaviour.
- Add integration coverage against local fixtures before adding external-site dependencies.

## Repository setup

The app, API and shared packages are public repositories. Keep the checkouts in
the sibling layout described in the
[local development workflow](docs/local-development.md); if you start fresh,
clone them beside the app:

```text
source/
  ottimo/
  ottimo-split/
    api/
    contracts/
    engine/
    components/
```

No token is needed for public clones or CI. If you restrict any repository to
private again, set `API_REPO_TOKEN` with read access to all four repos for
Netlify/CI.

## Local setup

Install dependencies, install the Chromium browser required by Playwright, then run the normal quality checks:

npm install
npx playwright install chromium
npm test
npm run lint
npm run build

For the full split workflow, build the shared packages in dependency order and
install the API dependencies as described in the local development workflow.
The app also needs the API checkout at the commit pinned in `api-rev.txt`.

## Pull requests

A change is ready when the quality gate passes and the PR explains what audit behaviour changed, what evidence is collected, what security boundary was affected, and how the behaviour was tested.

Documentation changes go through the same branch → PR → CI flow. Keep the README and docs accurate to the code as it stands: correct or remove anything that describes removed behaviour (for example Netlify Blobs, which was removed in PR #330), and never put secrets, keys, tokens or real account email addresses in docs — environment variable names and placeholders such as `<your-service-role-key>` are fine.

## License

The app and its shared packages are MIT licensed. See `LICENSE` in each
repository. By contributing, you agree that your contributions are licensed
under the same MIT license.
