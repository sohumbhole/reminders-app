# Reminders

A reminders app for one person that lives on the phone's Home Screen and sends its own notifications. You use it by hand, and your AI assistants (Claude, Muse, any other) use it through a small API. An owl sits on a branch, and every reminder hangs from it by a string: swipe it right for done, left to snooze an hour, tap to open.

**Every person runs their own copy.** There are no accounts: one copy is one person's reminders, one passcode, one set of keys and one phone that rings. So do not use someone else's address or keys; set up your own with the steps below. It fits in the free plans of GitHub, Vercel and Cloudflare for personal use.

- [docs/SETUP.md](docs/SETUP.md): put your own copy online, about 5 commands, no Node needed
- [docs/API.md](docs/API.md): how to add, find and change reminders, with examples
- [docs/MUSE.md](docs/MUSE.md): the message that moves an assistant's reminders into the app

## How it works
| Part | Where | Job |
|---|---|---|
| Screen | `src/`, `reminders/` | the owl, the tags, the bell |
| API | `api/`, on Vercel | the only way in, for the screen and for assistants |
| Rules | `shared/reminders-core.js` | dates, repeats, when to ping, how loud. The API and the screen share it |
| Data | three JSON files in your own **private** GitHub repo | every save is a commit, so nothing is ever lost |
| Clock | `worker/tick.js`, a Cloudflare Worker | asks the app once a minute to send what is due |

`python setup.py check` tries a live copy from end to end. `tests/rules.html` tests the rules in a browser (serve the folder first: `python -m http.server`).

The owl is a fan made model of Hoothoot from github.com/Pokemon-3D-api/assets. Pokemon belongs to Nintendo, Creatures and Game Freak; this is a personal, non commercial project with no connection to them.
