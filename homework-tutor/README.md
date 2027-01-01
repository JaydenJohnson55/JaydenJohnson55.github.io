# Tutti

A STEM tutor in a Chrome extension. You talk to it, it sees your page, and it works through problems on that page with you. This is a prototype.

## Install

1. Download this folder.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `extension` folder.
4. Click the Tutti button in the toolbar, or press Alt+Shift+H.
5. Open **Settings** in the panel. Add an Anthropic API key and turn on the microphone.

Anthropic bills your account for what Tutti uses, so set a spending limit there first. `practice/index.html` has sample problems. Open it through a local server (`python3 -m http.server`), because Chrome doesn't let extensions read local files by default.

## What it does

- Talks and listens, and can be interrupted. You can also type.
- Draws lines and up-or-down parabolas on the graph in front of you, one step at a time. The points come from `src/math.js`, not from the AI.
- Circles, points and writes on the page. You have a pen too.
- Watches you work, if you turn that on, and speaks up only for a mistake.
- Modes: Work with me, Study with me, Practice test, Exam prep (timed) and Just answer.
- Builds lessons you can click through, watch or talk through, with graphs, 3D models and check questions. Videos can be saved, with captions but no voice.
- Keeps a notebook of finished problems with pictures and steps, which prints as a cheat sheet.
- Follows class notes you upload.
- School mode gives hints and no final answers. In every mode, Tutti is told not to help with a graded test in progress. These are instructions to the AI, not a lock.

## Limits

- It looks at a fresh picture of the page whenever you talk. It isn't a continuous video feed.
- It draws on web pages only, not desktop apps or Chrome's own pages.
- Other curves, inequalities and 3D graphs aren't drawn exactly yet.
- Live study groups, accounts and a teacher or parent dashboard need a server and aren't built.

## Develop

`npm install`, then `npm run build` after changing `src/`. `npm test` checks the math, image and speech code. `npm run e2e` runs the real extension in Chromium against a fake AI, with fake speech.

## The 50-problem exam

`benchmark/` has 50 problems across STEM. `make.py` calculates the answers. `run.js` gives the exam to Claude, GPT or Gemini with your own key and grades it. See the top of that file.

`result-agents.json` is from 1 January 2027: Claude agents with Python and no answer key got 50 of 50. It measures the AI on typed questions with numeric answers, not Tutti itself. GPT and Gemini haven't been run.

## Privacy

Each time you ask something, or while Watch me is on, a picture of the visible part of the page goes to Anthropic with your words and any class notes. Chrome may send your speech to Google to turn it into text. The key, notebook and settings stay in the browser.

Fonts: Pixelify Sans and Atkinson Hyperlegible, under the SIL Open Font License (`extension/fonts/LICENSE.txt`).
