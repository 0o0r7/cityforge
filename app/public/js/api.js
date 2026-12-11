import { API_BASE } from './config.js';

export async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const response = await fetch(new URL(path, API_BASE), { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

export const post = (path, body, options = {}) => api(path, {
  ...options,
  method: 'POST',
  body: JSON.stringify(body ?? {}),
});

export async function board() {
  return api('/api/board');
}

export function roomSocket(roomId, token = '') {
  const url = new URL(`/api/rooms/${roomId}/socket`, API_BASE);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return token ? new WebSocket(url, [`seat.${token}`]) : new WebSocket(url);
}
