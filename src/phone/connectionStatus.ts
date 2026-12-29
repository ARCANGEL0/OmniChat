import type { BeeperStatus } from '../relay/messages';
import type { RelayState } from '../services/relayConnection';

export type Connection =
  | { mode: 'none' }
  | { mode: 'direct' }
  | { mode: 'demo' }
  | { mode: 'relay'; relay: RelayState; beeper?: BeeperStatus; live?: boolean };

export interface ConnectionStatus {
  tone: 'connected' | 'waiting' | 'offline';
  label: string;
  /** Shown above the chats when something keeps messages from coming through. */
  notice?: string;
}

export function connectionStatus(connection: Connection): ConnectionStatus {
  if (connection.mode !== 'relay') return { tone: 'connected', label: connection.mode === 'demo' ? 'Demo' : 'Connected' };
  if (connection.relay === 'unpaired') return { tone: 'offline', label: 'Pairing removed', notice: 'This phone is no longer paired. Unpair in Settings and scan the code in OmniChat Bridge again.' };
  if (connection.relay === 'paused') return { tone: 'offline', label: 'Relay paused', notice: 'OmniChat’s relay is paused for maintenance. It reconnects on its own.' };
  if (connection.relay === 'waiting') return { tone: 'offline', label: 'Computer offline', notice: 'Your computer is offline. Open OmniChat Bridge on it to keep chatting.' };
  if (connection.relay !== 'ready') return { tone: 'waiting', label: 'Connecting…' };
  if (connection.beeper === 'signed-out') return { tone: 'offline', label: 'Beeper signed out', notice: 'Sign in to Beeper Desktop on the OmniChat Bridge page on your computer.' };
  if (connection.beeper === 'unreachable') return { tone: 'offline', label: 'Beeper not running', notice: 'Beeper Desktop isn’t running on your computer. Open it to keep chatting.' };
  return { tone: 'connected', label: 'Connected to your computer' };
}
