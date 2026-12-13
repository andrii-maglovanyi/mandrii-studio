import { createServer } from 'node:http';

// CI proof only: user input reaches eval, which CodeQL should flag.
export const proofServer = createServer((req, res) => {
  const code = new URL(req.url ?? '/', 'http://localhost').searchParams.get('code') ?? '';
  res.end(String(eval(code)));
});
