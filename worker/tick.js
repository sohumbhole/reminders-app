// Cloudflare Worker reminders-tick: once a minute it asks the app to send what is due. Vercel's free plan only allows
// one timed run a day, which is why the clock lives here. If the check keeps failing and NTFY_TOPIC is set, it
// sends one push through ntfy.sh, at most once an hour, without any reminder text.
export default {
  async scheduled(event, env) {
    let why = "";
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch(env.TICK_URL, { method: "POST", headers: { Authorization: `Bearer ${env.TICK_SECRET}` }, signal: AbortSignal.timeout(25000) });
        const body = await r.text();
        if (r.ok) { console.log(body); return; }
        why = `${r.status} ${body.slice(0, 200)}`;
      } catch (e) { why = String(e); }
      if (i === 0) await new Promise((s) => setTimeout(s, 10000)); // the ping is claimed first, so a second try never doubles it
    }
    console.error(why);
    if (env.NTFY_TOPIC && new Date(event.scheduledTime).getUTCMinutes() === 0) {
      await fetch(`https://ntfy.sh/${env.NTFY_TOPIC}`, { method: "POST", headers: { Title: "Reminders app is not sending", Priority: "high" }, body: "The minute check failed. Ask Claude to look at the reminders tick." });
    }
  },
};
