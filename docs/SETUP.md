# Set up your own copy
For the AI doing the setup. The person only has to create the tokens in step 2 and do step 6 on the phone. Websites move their buttons: look at the live page before you tell anyone where to click.

You need Python 3.8 or newer, git, and an account at GitHub, Vercel and Cloudflare. The free plans are enough for one person.

**Mac note:** if Python says `CERTIFICATE_VERIFY_FAILED`, run the "Install Certificates" command that came with that Python, then try again.

## 1. Get the code
```
git clone https://github.com/sohumbhole/reminders-app
cd reminders-app
python setup.py keys --passcode <the passcode that opens the app>
```
This writes `setup.env` with every key already made. Git ignores that file. On a Mac the command may be `python3`.

## 2. Fill in the rest of `setup.env`
| Line | What | Where |
|---|---|---|
| `APP_NAME` | the address: `<name>.vercel.app`. Small letters, numbers and `-` | choose, for example `<firstname>-reminders` |
| `DATA_REPO` | `owner/name` of a new **private** repo, with a first commit on `main` | `gh repo create reminders-data --private --add-readme` |
| `DATA_GITHUB_TOKEN` | fine grained token: only that repo, permission Contents: Read and write | github.com/settings/personal-access-tokens |
| `VERCEL_TOKEN` | access token | vercel.com/account/settings/tokens |
| `VERCEL_TEAM_ID` | only if the project belongs in a team | leave empty first |
| `CLOUDFLARE_API_TOKEN` | template "Edit Cloudflare Workers" | dash.cloudflare.com/profile/api-tokens |
| `CLOUDFLARE_ACCOUNT_ID` | only if the clock step asks for it | it prints the choices |
| `NTFY_TOPIC` | optional: a secret topic name on ntfy.sh that gets one message if the clock keeps failing | leave empty |

The person makes the tokens and puts them in the file, so they never pass through a chat. **The GitHub token has an end date. When it ends, the app stops saving.** Choose the longest one, and at the end add a reminder in the app a week before.

A separate data repo is on purpose: the token opens nothing else, and the small commits the app makes stay out of the way.

## 3. Go live
```
python setup.py data      # is the repo private, and can we write to it
python setup.py deploy    # about a minute; prints the address
python setup.py clock     # the minute clock
python setup.py check     # must end with ALL PASSED
```
`deploy` says the address belongs to someone else: change `APP_NAME`, run it again.

## 4. Keep the keys safe
Save the address, `KEY_CLAUDE`, `KEY_MUSE` and the place of `setup.env` where the person keeps private notes for their AI. Each assistant uses only its own key, so every reminder shows who made it.

## 5. Teach the AIs
Write one page in the person's own notes: the address, the rule that new reminders go through this app, and a link to `docs/API.md`. Then fill in `docs/MUSE.md` and give it to the person.

## 6. On the phone (the person does this)
1. Open the address in Safari and sign in with the passcode.
2. Share, then Add to Home Screen.
3. Open it **from the new icon** and sign in once more. The icon keeps its own sign in, and an iPhone only allows notifications from there.
4. Tap the bell, then Allow notifications.
5. Under "Try each level", send each one and lock the phone to see how it lands.

Android: the same in Chrome.

## 7. Prove the clock
A new clock can take about 15 minutes to start. Then add one with `"when":"in 2m","ping":"once"` and see it arrive on the locked phone. Only then move real reminders.

## When something is wrong
| You see | Cause |
|---|---|
| Nothing arrives, "Try each level" works | the clock. Wait 15 minutes, then run `clock` again |
| "No device is signed up yet" | step 6 was done in Safari, not from the icon |
| `GitHub read 401` or `write 403` | the GitHub token ended or lacks Contents: Read and write. New token in `setup.env`, then `deploy` |
| `GitHub read 404` or saves fail | `DATA_REPO` is misspelled, or has no `main` branch |
| Other time zone than US Central | `TZ` in `shared/reminders-core.js`, then `deploy` |
| Forgot the passcode, or want another | `python setup.py keys --passcode <new>`, then `deploy`. Devices stay signed in |

To update to a newer version: `git pull`, `python setup.py deploy`, `python setup.py check`. Data and keys stay.
