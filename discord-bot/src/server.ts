import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { DiscordBotHandler } from './handlers';
import { verifyDiscordSignature } from './signature';
import type { DiscordInteraction } from './types';

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

export function createDiscordBotServer(params: {
  publicKeyHex: string;
  handler: DiscordBotHandler;
}): Server {
  return createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      sendJson(res, 200, { status: 'ok', service: 'codepulse-discord-bot' });
      return;
    }

    if (req.method !== 'POST' || req.url?.split('?')[0] !== '/interactions') {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    const rawBody = await readRawBody(req);
    const signatureHex = req.headers['x-signature-ed25519'];
    const timestamp = req.headers['x-signature-timestamp'];

    const verified = verifyDiscordSignature({
      publicKeyHex: params.publicKeyHex,
      signatureHex: Array.isArray(signatureHex) ? signatureHex[0] : signatureHex,
      timestamp: Array.isArray(timestamp) ? timestamp[0] : timestamp,
      rawBody,
    });

    if (!verified) {
      sendJson(res, 401, { error: 'Invalid request signature' });
      return;
    }

    let interaction: DiscordInteraction;
    try {
      interaction = JSON.parse(rawBody) as DiscordInteraction;
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON payload' });
      return;
    }

    const reply = await params.handler.handleInteraction(interaction);
    sendJson(res, 200, reply);
  });
}
