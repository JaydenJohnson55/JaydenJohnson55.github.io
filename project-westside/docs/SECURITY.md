# Security

A static site: no server code, accounts, cookies, forms or keys. Settings are kept in the visitor's own browser.

## Strix scan: NOT RUN

The owner asked for [Strix](https://github.com/usestrix/strix) on every app. On 2026-12-26 Strix 1.8.1 was installed, but the scan did not start: no AI provider key was supplied. To run it from the repository root, with Docker running:

```sh
export STRIX_LLM=... LLM_API_KEY=... STRIX_TELEMETRY=0
strix -n -m standard --max-budget 5 -t ./project-westside/app/src -t http://host.docker.internal:5300/westside/
```

## Checks that were run, 2026-12-26

| Check | Result |
|---|---|
| `npm audit` | 0 known vulnerabilities |
| detect-secrets | None found |
| Bandit on the Python pipeline | No exploitable issue. It flagged pickle files, which the pipeline writes and reads itself, one MD5 used only to vary building looks, and missing timeouts. |
| Manual review of page inputs | Link settings are limited to allowed values. Shop names, search text and weather reports are inserted as text, never as HTML. |
| Browser test | Script placed in search, building names and weather text does not run. A request to another site is blocked by the page's policy. |
| Semgrep | Not run. Its rules could not be downloaded. |

## Owner decision

On 2026-12-26 the owner approved publishing without the Strix scan. It should be run once a key is available. The same day the owner approved publishing the redesigned portfolio pages without it.

## Update, 2026-12-31

Added aerial photos, a view from above and forecast weather. Strix was NOT RUN on this version either: there is still no key. The page's policy did not need to be loosened: photos are the site's own files, and forecasts come from the same weather service. Broken or missing forecast data is covered by tests.

### Version of 2027-01-01

Added Westwood, UCLA, USC and South Central, the Metro, address search, and a map you can jump from. Strix was NOT RUN: there is still no key. This version is not published. The page's policy is unchanged. Browser checks confirm that the policy blocks other sites and that outside text is never run as code. Typed text is shown as plain text, and the address data holds block ranges, never a list of homes.

## Protections

- The production pages carry a Content Security Policy: own files only, plus `api.weather.gov`.
- The weather request sends no cookies and no referrer. The National Weather Service sees the visitor's IP address, as any site would.
