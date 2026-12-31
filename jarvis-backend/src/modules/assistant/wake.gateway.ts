import type { Server } from 'http';
import jwt from 'jsonwebtoken';
import { WebSocket, WebSocketServer } from 'ws';
import { env } from '../../config/env';

/**
 * Relays microphone audio from a signed-in browser to the wake-word detector.
 * The first message must be {"token": "<access token>"}; everything after it is raw audio.
 */
export function attachWakeGateway(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws/wake', maxPayload: 256 * 1024 });

  wss.on('connection', (client) => {
    let upstream: WebSocket | null = null;
    const deadline = setTimeout(() => client.close(4401, 'Sign in required'), 5_000);

    client.on('message', (data, isBinary) => {
      if (upstream) {
        // Drop audio rather than queue it if the detector falls behind.
        if (isBinary && upstream.readyState === WebSocket.OPEN && upstream.bufferedAmount < 512 * 1024) upstream.send(data);
        return;
      }
      try {
        jwt.verify(JSON.parse(data.toString()).token, env.JWT_ACCESS_SECRET);
      } catch {
        client.close(4401, 'Sign in required');
        return;
      }
      clearTimeout(deadline);
      upstream = new WebSocket(`${env.JARVIS_VOICE_URL.replace(/^http/, 'ws')}/v1/voice/wake`);
      upstream.on('message', (event) => client.readyState === WebSocket.OPEN && client.send(event.toString()));
      upstream.on('close', () => client.close(1011, 'Voice service disconnected'));
      upstream.on('error', () => client.close(1011, 'Voice service unavailable'));
    });
    client.on('error', () => client.terminate());
    client.on('close', () => {
      clearTimeout(deadline);
      upstream?.close();
    });
  });
  return wss;
}
