# The message for Muse
For the AI that did the setup: replace every `<...>`, leave the key out, and give the person the text between the lines. Say in one sentence where the key is (`KEY_MUSE` in `setup.env`); they paste it only into the box Muse shows for the connector's key, not into the chat. Connectors are made in Muse on the web.

---
I now have my own Reminders app at <address>. It is a web app on my Home Screen with its own notifications. From now on my reminders live there, not in here.

**Why:** a reminder from you looks like every other message from you, so I miss it. The Reminders app has its own icon and its own marks, so I see at once that something needs doing, and it keeps asking until I tick it off.

**Connect to it.** Make a custom connector for the API at <address>/api/reminders. Guide: https://github.com/sohumbhole/reminders-app/blob/main/docs/API.md (plain text: https://raw.githubusercontent.com/sohumbhole/reminders-app/main/docs/API.md). Read the whole guide first. The key goes in the header as `Authorization: Bearer <key>`; ask me for it in the connector's key box. Then read the list once (GET) and tell me it works.

**Move everything over, one at a time:**
1. List every reminder you have for me, also the repeating ones, the constant ones and the nudges you send by yourself. Show me the list before you change anything.
2. For each one: look if it is in the app already, add it if not, with its own `key`, and see that it was saved. Only then switch yours off. Never both, never neither.
3. Repeating ones use `repeat`. Ones that must nag me until done use `ping`, for example `30m` or `3h`.
4. Tell me what you moved, and what you could not move and why.

**How loud:** `low` for a soft nudge, `normal` for most things, `high` for what matters today (repeats every 3 hours), `critical` only for what I must not miss (rings 3 times, then every hour). Ask me when you are not sure.

**From now on:**
- "Remind me to..." means: add it to the app and tell me the time you set.
- Something you want to nudge me about yourself also goes through the app: `"when":"in 1m","ping":"once"`.
- "Done", "later" and "drop it" change the one in the app.
- Before you tell me what is coming up, read the app. I also add and tick off things there by hand.
- Normal chat, answers and news stay here with you.
- If I say "keep this one in Muse", keep that one here and do not put it in the app. I may change my mind for any reminder.
- If the app does not answer, remind me yourself and tell me.

Save these rules in your memory.
---
