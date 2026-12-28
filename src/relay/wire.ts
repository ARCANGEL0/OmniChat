import { readUint32, writeUint32 } from './bytes';

export type PeerRole = 'host' | 'phone';

export interface Peer {
  id: number;
  role: PeerRole;
}

export type RelayErrorCode = 'unauthorized' | 'room-busy' | 'too-large' | 'rate-limited' | 'bad-request';

/**
 * Plain JSON text frames between an end and the relay. Everything else is binary:
 * a 4-byte peer id followed by a sealed frame the relay can't read.
 */
export type RelayControl =
  | { type: 'auth'; token: string }
  | { type: 'ready'; you: number; peers: Peer[] }
  | { type: 'joined'; peer: Peer }
  | { type: 'left'; peer: number }
  | { type: 'error'; code: RelayErrorCode };

export function roomUrl(origin: string, roomId: string, role: PeerRole): string {
  return `${origin.replace(/^http/, 'ws')}/v1/rooms/${roomId}?role=${role}`;
}

/** Binary frames name the peer they're for (sent by the Bridge) or from (delivered to the Bridge). */
export function writeEnvelope(peer: number, frame: Uint8Array): Uint8Array {
  const data = new Uint8Array(4 + frame.length);
  writeUint32(data, 0, peer);
  data.set(frame, 4);
  return data;
}

export function readEnvelope(data: Uint8Array): { peer: number; frame: Uint8Array } {
  if (data.length < 4) throw new Error('Unreadable relay frame');
  return { peer: readUint32(data, 0), frame: data.subarray(4) };
}

export function parseControl(text: string): RelayControl | undefined {
  let value: any;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  const isPeer = (peer: any) => Number.isInteger(peer?.id) && (peer.role === 'host' || peer.role === 'phone');
  switch (value?.type) {
    case 'auth': return typeof value.token === 'string' ? value : undefined;
    case 'ready': return Number.isInteger(value.you) && Array.isArray(value.peers) && value.peers.every(isPeer) ? value : undefined;
    case 'joined': return isPeer(value.peer) ? value : undefined;
    case 'left': return Number.isInteger(value.peer) ? value : undefined;
    case 'error': return typeof value.code === 'string' ? value : undefined;
    default: return undefined;
  }
}
