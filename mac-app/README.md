# Start for Mac

A small Mac app that shows the Start page (`mac.html`) as floating widgets on your desktop.
The window is fully transparent: no title bar, no red/yellow/green buttons, no background.
Drag it by any empty space between the widgets. Quit with Cmd+Q, close with Cmd+W, or use the Start menu.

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

Because there is no frame, the transparent area of the window still catches clicks, so size the
window to fit your widgets (drag its edges from the very edge, or use Window → Zoom).
