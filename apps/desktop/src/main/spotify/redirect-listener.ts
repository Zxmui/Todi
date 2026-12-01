import http from 'node:http';
import { SpotifyError } from './types';

const page = (message: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Todi</title></head>` +
  `<body style="font-family:Segoe UI,system-ui,sans-serif;padding:40px;text-align:center"><p>${message}</p></body></html>`;

/**
 * Listens once on 127.0.0.1:<port> for Spotify's redirect and resolves with the
 * authorization code. The server is closed in every outcome.
 */
export function waitForRedirect(opts: { port: number; state: string; timeoutMs: number }): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const server = http.createServer((req, res) => {
      res.setHeader('connection', 'close');
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${opts.port}`);
      if (req.method !== 'GET' || url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }
      if (url.searchParams.get('state') !== opts.state) {
        res.writeHead(400, { 'content-type': 'text/plain' }).end('Unexpected request.');
        return;
      }
      const code = url.searchParams.get('code');
      if (code) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page('Spotify is connected to Todi. You can close this tab.'));
        finish(() => resolve(code));
      } else {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page("Spotify wasn't connected. You can close this tab."));
        const error = url.searchParams.get('error');
        finish(() => reject(new SpotifyError(error === 'access_denied' ? 'denied' : 'unknown', error ?? 'No code returned')));
      }
    });

    const timer = setTimeout(() => finish(() => reject(new SpotifyError('timeout'))), opts.timeoutMs);

    function finish(outcome: () => void) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Stop accepting connections now; let the reply page reach the browser,
      // then drop anything left open.
      server.close();
      setTimeout(() => server.closeAllConnections(), 1000).unref();
      outcome();
    }

    server.on('error', (e: NodeJS.ErrnoException) =>
      finish(() => reject(new SpotifyError(e.code === 'EADDRINUSE' ? 'port-busy' : 'unknown', e.message))),
    );
    server.listen(opts.port, '127.0.0.1');
  });
}
