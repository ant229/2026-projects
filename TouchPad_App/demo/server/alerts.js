// Emails the owner when something breaks, because Vercel's free plan keeps logs for only an hour.
// It needs RESEND_API_KEY and ALERT_EMAIL. Without both, problems are only logged.

const HOUR = 3_600_000;
const sent = new Map(); // what broke: the hour it was last emailed

export const alertsReady = () => Boolean(process.env.RESEND_API_KEY && process.env.ALERT_EMAIL);

async function email(what, details, hour) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'content-type': 'application/json',
      // Vercel can run several servers. Resend refuses a second email with the same key, whichever server sends it.
      'idempotency-key': `${what}/${hour}`,
    },
    body: JSON.stringify({
      from: 'Touchpad alerts <onboarding@resend.dev>',
      to: process.env.ALERT_EMAIL,
      subject: `Touchpad: ${what}`,
      text: `${what}.\n\n${details}\n\nIf this keeps happening, you get one email an hour about it.`,
    }),
    signal: AbortSignal.timeout(3000), // the visitor may be waiting for this too
  });
  if (!response.ok && response.status !== 409) throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
}

/**
 * Logs a problem and emails it, at most once an hour for each `what`. Never throws.
 * Wait for it before answering, because Vercel can pause the server once the answer is sent.
 */
export async function report(what, details) {
  console.error(`${what}.`, details);
  const hour = Math.floor(Date.now() / HOUR);
  if (!alertsReady() || sent.get(what) === hour) return;
  sent.set(what, hour);
  try {
    await email(what, details?.stack ?? details, hour);
  } catch (error) {
    sent.delete(what); // so the next problem tries again
    console.error('The alert email was not sent.', error);
  }
}
