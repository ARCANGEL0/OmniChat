import { BeeperClient, type BeeperAccount, type BeeperChat, type BeeperConfig } from './beeperClient';
import { BeeperApiError } from './beeperErrors';

export interface BeeperConnection {
  client: BeeperClient;
  accounts: BeeperAccount[];
  chats: BeeperChat[];
}
export type BeeperClientFactory = (config: BeeperConfig) => BeeperClient;

export async function connectToBeeper(config: BeeperConfig, factory: BeeperClientFactory = value => new BeeperClient(value)): Promise<BeeperConnection> {
  const client = factory(config);
  await client.getInfo();
  const [accounts, chatPage] = await Promise.all([client.listAccounts(), client.listChats()]);
  return { client, accounts, chats: chatPage.chats };
}

export function connectionErrorMessage(error: unknown): string {
  if (error instanceof BeeperApiError) {
    switch (error.kind) {
      case 'unauthorized': return 'Beeper rejected the token. Check the approved-connection token.';
      case 'forbidden': return 'Beeper denied this action. Check Allow sensitive actions for the token.';
      case 'timeout': return 'Beeper did not answer in time. Check that the server is running and reachable.';
      case 'configuration':
      case 'offline': return error.message;
      case 'network': return 'Could not reach the configured server. Check its URL, HTTPS/CORS support, and Even Hub network permission.';
      default: return error.message;
    }
  }
  return error instanceof Error ? error.message : 'Could not connect to Beeper';
}
