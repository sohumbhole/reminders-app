# Reminders API
Your copy's address is `https://<name>.vercel.app`; below it is `$ORIGIN`. Everything goes through one address:

`$ORIGIN/api/reminders` with the header `Authorization: Bearer <key>`

- Each assistant has its own key (`KEY_CLAUDE`, `KEY_MUSE`); the app shows who made what. Keys go in the header only, never in an address.
- Bodies and answers are JSON. All times are US Central, written as a normal clock.
- Never edit the data files by hand. The API checks and tidies every field, so the format is always right.

```
curl -X POST "$ORIGIN/api/reminders" -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"text":"Call the bank","when":"in 2h","key":"call-bank"}'
```

## Add (POST), one object or `{"reminders":[...]}`
```json
{"text":"Dentist at 5:15 PM","when":"2027-01-12 16:15","priority":"high","context":"12 Main St","ping":"30m","key":"dentist-jan12"}
```
| field | what |
|---|---|
| text, when | required. when: `2027-01-12 17:15`, `2027-01-12` (9 AM), `in 30m`, `in 2h`, `in 3d` |
| priority | low, normal, high, critical (table below). Nothing given = normal |
| context, notes | place or person; longer detail (shown in the notification for high and critical) |
| ping | `once`, `daily` (8 PM), or `5m` to `24h` until ticked off. Left out = the priority's usual pace |
| escalate | `{"after":"2h","ping":"30m"}`: faster if still open after that long |
| repeat | daily, weekdays, weekly, monthly, or `mon,wed,fri` |
| key | your own short name for it. The same key again returns the existing one instead of a twin. Always send one |

**Something to say right now** (a nudge): `"when":"in 1m","ping":"once"`, with the priority that fits. The clock checks every minute.
```json
{"text":"Drink water before the gym","when":"in 1m","priority":"low","ping":"once","key":"water-dec27"}
```
**One thing, one reminder.** Look first (GET), then change the one that is there with PATCH instead of adding your own version. The API checks this too, whatever key or wording you use:
- The same `key`: nothing is added, you get the existing one with `already_there`.
- Another key, but it looks like one that is there (same time and similar words, or the same words within 3 days, or both already due): **409**, nothing is saved, and `existing` holds that reminder. Change that one. Only if it truly is a different thing, send it again with `"separate": true`. Never use `separate` just to get past the answer.
- Found two for one thing: `PATCH {"id":"<goes>","action":"merge","into":"<stays>"}`. The one that stays also answers to the other's key.

**Moving a reminder an assistant sends today:** look for it first (GET), add it if missing, see the 201 or `already_there`, and only then switch the old one off. Never both, never neither. If the API can not be reached, send it the old way and say so.

Many at once: `{"reminders":[...]}`, up to 50. All are saved, or none.

A mistake (unknown field, impossible date) comes back as 400 with a plain sentence saying what to fix.

## Levels
| priority | on the lock screen | usual pace |
|---|---|---|
| low | 😌 soft: asks for no sound, one line | once |
| normal | 🦉 one banner | then daily at 8 PM |
| high | ❗ and its notes | every 3 hours |
| critical | 🚨 rings 3 times in 10 minutes as separate banners | then every hour |

Repeat pings only 8 AM to 11 PM; the first ring is always at its exact time. More than 3 at once become one list, alarms stay separate. Limit 100 a day.
Critical is for the few things that must not be missed. If everything is an alarm, nothing is.

## Find (GET)
`?state=open`, `snoozed`, `done`, `dropped`; `priority=`, `q=word`, `overdue=true`, `before=`, `after=`, `id=`. Combine freely.

## Change (PATCH)
`{"id":"r_...","action":"done"}`, `"drop"`, `"reopen"`, or `{"id":"r_...","action":"snooze","until":"in 1h"}`. Or send any field to change it. Done on a repeating one moves it to the next date. Nothing is ever erased. `reopen` may also carry `until`, to put a snooze back.

## What an answer looks like
```json
{"id":"r_1a2b3c4d5e","text":"Call the bank","when":"2027-01-12T21:00:00.000Z","when_central":"Tue, Jan 12, 3:00 PM","priority":"normal",
 "context":"","notes":"","ping":"daily","escalate":null,"repeat":null,"state":"open","overdue":false,"key":"call-bank","created_by":"muse",
 "next_ping_central":"Tue, Jan 12, 3:00 PM"}
```
GET gives `{"now","paused_until","count","reminders":[...]}`. Without `state` it gives open and snoozed ones. Codes: 201 added, 200 fine, 400 with a sentence on what to fix, 401 wrong key, 404 no such id, 502 could not save, try again.

## Notifications (`$ORIGIN/api/push`, same header)
- GET: devices that get them, and whether they are paused.
- POST `{"test":true,"level":"soft"}` (or `normal`, `big`, `alarm`): a test on every device.
- POST `{"pause":"in 2h"}` stops all of them for a while, `{"pause":null}` starts them again.

Signing a phone up happens on the phone itself: the bell in the app.

## What an iPhone allows
Notifications only come from the Home Screen icon. The app can not break through Do Not Disturb or a silent phone. The picture on a notification is always the app's own icon, so the mark at the start (😌 🦉 ❗ 🚨) tells the levels apart.
