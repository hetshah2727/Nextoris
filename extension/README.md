# Nextoris Ball (Chrome / Edge extension)

Draws the Nextoris agent ball directly on top of the tab you're working in,
with no window or box behind it. A web page can't draw outside its own tab,
which is why this lives in an extension.

## Install (once per browser)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `extension` folder.
4. Reload the Nextoris tab.

## Use

Tap **Speak** in Nextoris, then pick a tab. Chrome jumps to that tab and the ball
appears in its corner. Nextoris greets you and begins listening for **“Hey Nextoris”**;
say the wake phrase followed by your command, or say the phrase and then the command.
You can keep speaking through several sentences; a five-second pause sends the full request.
For two minutes after each exchange, speak a follow-up without repeating the wake phrase:

- Click the ball to give a command without the wake phrase. Drag it to snap it to any corner;
  the corner is remembered.
- Hover the ball to open its panel: mic, **open Nextoris**, and **stop sharing**.
- The ball follows you to whichever tab is active. It hides on the Nextoris tab,
  which has its own ball, and on pages Chrome protects (`chrome://`, the Web Store).

Keep the Nextoris tab open: it runs the voice, the agent and the screen share.
The ball only shows their state.

## Files

| File | What it does |
| --- | --- |
| `background.js` | Routes state from the Nextoris tab to the tab you're viewing, and sends actions back |
| `content.js` | On the Nextoris page: bridge. On every other page: draws the ball in a closed shadow root |
| `ball-css.js` | **Generated** from the app's CSS: run `npm run ext:css` after changing the ball's styles |
| `fonts/` | Inter Tight, Latin subset (SIL Open Font License) |
| `logo.svg` | Copy of the app's current `src/app/icon.svg` mark |

After editing the extension, click its reload icon in `chrome://extensions`.
