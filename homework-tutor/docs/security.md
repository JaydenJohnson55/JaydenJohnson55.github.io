# Security record

## Strix scan

**Not run.** As of 1 January 2027 there was no AI provider key and no running Docker service where this was built. Run it before publishing or sharing the extension.

## How it is built

- The API key is stored in extension storage that web pages and the drawing layer can't read. It is sent only to `api.anthropic.com`.
- The extension's pages allow no outside scripts, and can connect only to `api.anthropic.com`.
- It can see a page only after you click its button there, unless you turn on "Keep my pet on every page".
- AI text is shown as text, never as HTML. Equations are read by a small parser, never run as code.
- Text on a page can try to mislead the AI. The worst it can do is draw on the page, save a note, search the web or say something wrong. It can't click, type, submit or read the key.
- Lesson files from friends are rebuilt field by field, so unknown content is dropped.

## Known risks

- Anyone who can use the computer's Chrome profile can read the saved key. Selling this needs a server that holds the key instead.
- A web page can notice that Tutti is open.
- Students' data, especially for children under 13 and for schools, brings legal duties that this prototype doesn't address.
