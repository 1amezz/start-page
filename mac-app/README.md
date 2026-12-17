# Start for Mac

A small Mac app that opens the Start page (`mac.html`) in a frameless, frosted-glass window.
There is no title bar. The traffic-light buttons float over the page, and the strip above
the toolbar drags the window. The glass is macOS's own blur, so it shows your desktop behind it.

Links and searches open in your default browser. The app is just the start page.

## Build it (one time, on your Mac)

1. Install Node.js from https://nodejs.org (the LTS installer).
2. Get this folder: on GitHub choose Code, then Download ZIP, and unzip it. Or run
   `git clone https://github.com/1amezz/start-page.git`.
3. In Terminal:

       cd start-page/mac-app
       npm install
       npm run pack

4. Open `dist/Start-darwin-*/` and drag **Start.app** into your Applications folder (then into the Dock if you like).

To try it without building: `npm start`.

## Updating

The app loads the page from the web, so page updates show up the next time you open it.
You only rebuild if `mac-app/` itself changes.

## Window menu

Window → Keep on Top floats it above other windows.
