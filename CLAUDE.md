# For any AI working in this repo
- Setting up a copy for someone: follow `docs/SETUP.md`. Using it: `docs/API.md`.
- One copy is one person. Never point a copy at another person's address, keys or data repo.
- `setup.env` holds every secret. Never commit, print or paste it. The data repo must be private.
- Change rules only in `shared/reminders-core.js`; the API and the screen both use it. Then open `tests/rules.html`.
- After any change: `python setup.py deploy`, then `python setup.py check` until ALL PASSED.
- Do not change the VAPID keys on a running copy: every device would lose its notifications.
