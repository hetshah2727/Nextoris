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
You can keep speaking through several sentences; a short pause after a finalized phrase sends the request.
For two minutes after each exchange, speak a follow-up without repeating the wake phrase:

- Click the ball to open or close the conversation. Use the microphone button to give a command
  without the wake phrase. Drag the ball to snap it to any corner;
  the corner is remembered.
- The conversation panel shows the complete selected task: your messages, Nextoris replies,
  command activity, questions, results, and shared-tab screenshots. Scroll back to read
  older messages; new activity follows automatically only while you are near the bottom.
- Type a reply or answer a question directly in the panel. Enter sends; Shift+Enter
  adds a new line. Replies stay attached to the displayed task, even after leaving its
  chat in the main app. Sending is disabled while that task is running.
- Use **Hide conversation** to collapse the history, then choose **Show conversation**
  to see it again.
- The ball follows you to whichever tab is active. It hides on the Nextoris tab,
  which has its own ball, and on pages Chrome protects (`chrome://`, the Web Store).

Keep the Nextoris tab open: it runs the voice, the agent and the screen share.
The ball mirrors the task conversation and sends your replies back to that same app.

## Files

| File | What it does |
| --- | --- |
| `background.js` | Routes state from the Nextoris tab to the tab you're viewing, and sends actions back |
| `content.js` | On the Nextoris page: bridge. On every other page: draws the ball in a closed shadow root |
| `ball-css.js` | **Generated** from the app's CSS: run `npm run ext:css` after changing the ball's styles |
| `fonts/` | Inter Tight, Latin subset (SIL Open Font License) |
| `logo.svg` | Copy of the app's current `src/app/icon.svg` mark |

After editing the extension, click its reload icon in `chrome://extensions`, then reload
Nextoris and the shared tab. If you installed from a downloaded ZIP, download and extract
the updated extension first, then reload that unpacked folder.
