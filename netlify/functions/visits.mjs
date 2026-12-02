import { createHash } from 'node:crypto';
import { connectLambda, getStore } from '@netlify/blobs';
import { isValidSession, json } from './_session.mjs';

/** The day as the readers live it, so "today" turns over at midnight in Romania. */
function today() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
}

/**
 * POST records a visit; GET (editor only) returns how many distinct visitors
 * came today. A visitor is a one-way hash of IP + browser + day, so no IP is
 * stored and the same person cannot be followed from one day to the next.
 */
export async function handler(event) {
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    return json(500, { error: 'Serverul nu este configurat.' });
  }

  const day = today();

  try {
    connectLambda(event);
    const store = getStore('visits');

    if (event.httpMethod === 'POST') {
      const ip = event.headers['x-nf-client-connection-ip'] ?? event.headers['client-ip'] ?? '';
      const visitor = createHash('sha256')
        .update(`${secret}|${day}|${ip}|${event.headers['user-agent'] ?? ''}`)
        .digest('base64url');

      await store.set(`${day}/${visitor}`, '');
      return json(200, {});
    }

    if (event.httpMethod === 'GET') {
      if (!isValidSession((event.headers.authorization ?? '').replace(/^Bearer /u, ''), secret)) {
        return json(401, { error: 'Sesiunea a expirat. Intră din nou cu parola.' });
      }

      // shortcut: lists every key of the day, fine for thousands of visitors; keep a running total if it grows past that.
      const { blobs } = await store.list({ prefix: `${day}/` });
      return json(200, { today: blobs.length });
    }

    return json(405, { error: 'Metodă nepermisă.' });
  } catch {
    return json(502, { error: 'Nu am putut număra vizitele.' });
  }
}
