import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';

/**
 * What a fake route answers: a status with a JSON or a raw text body
 * (optionally after a delay), or 'hang' to never answer.
 */
export type FakeAnswer =
  | { status: number; json: unknown; delayMs?: number }
  | { status: number; text: string; delayMs?: number }
  | 'hang';

export interface RecordedRequest {
  path: string;
  headers: Record<string, string | string[] | undefined>;
  /** Parsed JSON, or the raw text when it isn't JSON. */
  body: unknown;
}

export interface FakeRoute {
  /** Sets the answer for every later request until changed. */
  respond(answer: FakeAnswer): void;
  requests: RecordedRequest[];
}

export interface FakeServices {
  /** Base URLs to give `buildApp`; all three point at this one server. */
  urls: { turnstile: string; resend: string; telegram: string };
  siteverify: FakeRoute;
  email: FakeRoute;
  telegram: FakeRoute;
  /** Cancels delayed answers and destroys every open socket, so a hanging request can't keep it open. */
  close(): Promise<void>;
}

function fakeRoute(initial: FakeAnswer) {
  let answer = initial;
  const route: FakeRoute = {
    respond: (next) => {
      answer = next;
    },
    requests: [],
  };
  return { route, answer: () => answer };
}

function parseBody(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function readBody(request: IncomingMessage): Promise<string> {
  let text = '';
  request.setEncoding('utf8');
  for await (const chunk of request) text += String(chunk);
  return text;
}

function send(response: ServerResponse, answer: Exclude<FakeAnswer, 'hang'>, timers: Set<NodeJS.Timeout>): void {
  const write = () => {
    if ('json' in answer) {
      response.writeHead(answer.status, { 'content-type': 'application/json' }).end(JSON.stringify(answer.json));
    } else {
      response.writeHead(answer.status, { 'content-type': 'text/plain' }).end(answer.text);
    }
  };
  if (!answer.delayMs) {
    write();
    return;
  }
  const timer = setTimeout(() => {
    timers.delete(timer);
    write();
  }, answer.delayMs);
  timers.add(timer);
}

/**
 * A stand-in for Cloudflare siteverify, Resend's `/emails` and Telegram's
 * `/bot<token>/sendMessage` on 127.0.0.1 with a random port (design.md §9).
 * Real HTTP, so the API's real `fetch` code runs; no `fetch` mock.
 */
export async function startFakeServices(): Promise<FakeServices> {
  const siteverify = fakeRoute({ status: 200, json: { success: true, 'error-codes': [] } });
  const email = fakeRoute({ status: 200, json: { id: 'fake-email-id' } });
  const telegram = fakeRoute({ status: 200, json: { ok: true, result: { message_id: 1 } } });

  const pick = (path: string) => {
    if (path === '/turnstile/v0/siteverify') return siteverify;
    if (path === '/emails') return email;
    if (/^\/bot[^/]+\/sendMessage$/.test(path)) return telegram;
    return undefined;
  };

  const sockets = new Set<Socket>();
  // Delayed answers not sent yet; close() cancels them.
  const timers = new Set<NodeJS.Timeout>();
  const server = createServer((request, response) => {
    void (async () => {
      const path = request.url ?? '';
      const target = request.method === 'POST' ? pick(path) : undefined;
      const body = await readBody(request);
      if (!target) {
        response.writeHead(404).end();
        return;
      }
      target.route.requests.push({ path, headers: request.headers, body: parseBody(body) });
      const answer = target.answer();
      if (answer === 'hang') return;
      send(response, answer, timers);
    })();
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    urls: { turnstile: url, resend: url, telegram: url },
    siteverify: siteverify.route,
    email: email.route,
    telegram: telegram.route,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        for (const socket of sockets) socket.destroy();
      }),
  };
}
