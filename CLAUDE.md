# Working rules for this repository

## Security testing
- Always run a [Strix](https://github.com/usestrix/strix) security scan on every app here before it is published or after any significant change. This is the owner's standing instruction.
- Run it only against this repository's own code and a local copy of the site (`http://127.0.0.1`), never against third-party services the apps talk to.
- Strix needs Docker and an API key for an AI provider, which is billed to the owner. Never commit the key. If no key is available, say the scan was not run. Do not report it as passed.
- Record the date, scan mode, findings and fixes in the app's docs.

## Publishing
- Work on a branch. Pushing to `main` publishes the live site, so get the owner's approval first.
