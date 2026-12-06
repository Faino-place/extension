# Contributing

Thank you for helping with Faino. You can open an issue or send a pull request.

## Before you start

- For a bug, open an issue. Say what you did, what you expected and what happened. Add the Faino version (in the side panel, open the … menu and choose About and privacy) and the Chrome version.
- For a new feature or a large change, open an issue first, so that we can agree on the change before you write it.

## Pull requests

- Keep a pull request to one change.
- Run the tests (see the README). Add a test for a bug fix or a new behaviour.
- Sign off each commit to agree to the [Developer Certificate of Origin](https://developercertificate.org/): use `git commit -s`. This adds a `Signed-off-by` line with your name and e-mail.
- By contributing, you agree that your contribution is under the [Apache License 2.0](LICENSE).

This repository receives the code from Faino's private repository at each release. When we accept your pull request, we apply it there. It comes back here with the next release, and the release commit names you as a co-author. We close the pull request with a link to that release.

## Rules for the code

The Chrome Web Store checks the first two rules, so a change that breaks them cannot ship.

- Do not load scripts, WebAssembly or models from another host. The extension runs only files from its own package. The large files that are not in git come from `tools/fetch-vendor-binaries.py`, which checks each one against `tools/vendor-wasm.sha256`.
- Do not add minified, obfuscated or base64-encoded code. Put third-party code in `vendor/<name>/`, unminified, with its licence file and a README that gives the source. Add a row for it to [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Add a network request only when a feature needs it. The [privacy policy](https://www.faino.place/privacy) must name each host that the extension contacts.
- Do not send a user's records anywhere. They stay in the browser.
