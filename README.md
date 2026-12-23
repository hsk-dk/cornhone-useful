# cornhone-useful

Minimal webapp to handle the score during a friendly cornhole game.

## Overview

This project is a lightweight HTML-based scoreboard for casual cornhole matches.

## Features

- Track team scores during play
- Round history with edit/delete for the latest round
- Toggle between exact-21 and at-least-21 win modes
- Starter indicator: shows which team starts each round (alternates)
- Static web app (no backend required), works offline once loaded
- Uses the Useful design system (useful-design, version-locked copy)

## Getting Started

1. Clone the repository:

   ```bash
   git clone https://github.com/hsk-dk/cornhone-useful.git
   ```

2. Open the project folder.
3. Serve the folder with any static web server and open `cornhole.html`, for example:

   ```bash
   python3 -m http.server 8000
   ```

   The app is an ES module, so it does not run from a `file://` address.

## Usage

- Launch the app in a browser.
- Update scores as each round is played.
- Reset when starting a new game.

## Useful design

The look comes from [useful-design](https://github.com/hsk-dk/useful-design). `useful.css` and `useful.js` are local copies, locked to one version and checksum in `useful-design.lock`. CI fails if they change by accident.

- Check: `npm run check`
- Upgrade on purpose: copy the new `dist/useful.css` and `dist/useful.js` over the copies, then run `node scripts/check-design-lock.mjs --update`
- App-specific styling is in `cornhole.css` and uses tokens only. `--text-score` (the score figure) is the app's own token.

## Tech Stack

- HTML
- CSS
- Vanilla JavaScript

## License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for details.
