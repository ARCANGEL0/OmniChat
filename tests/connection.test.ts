import { describe, expect, it, vi } from 'vitest';
import { connectToBeeper } from '../src/services/connection';
import { BeeperApiError } from '../src/services/beeperErrors';

describe('connectToBeeper', () => {
  it('authenticates only the explicitly configured origin', async () => {
    const client = {
      getInfo: vi.fn().mockResolvedValue({}),
      listAccounts: vi.fn().mockResolvedValue([]),
      listChats: vi.fn().mockResolvedValue({ chats: [] }),
    };
    const factory = vi.fn().mockReturnValue(client);
    await connectToBeeper({ baseUrl: 'https://beeper.example', token: 'secret-token' }, factory);
    expect(factory).toHaveBeenCalledOnce();
    expect(factory).toHaveBeenCalledWith({ baseUrl: 'https://beeper.example', token: 'secret-token' });
    expect(client.listChats).toHaveBeenCalledOnce();
  });

  it('preserves unauthorized errors without discovering another host', async () => {
    const client = {
      getInfo: vi.fn().mockRejectedValue(new BeeperApiError('unauthorized', 'Beeper rejected the access token', 401)),
      listAccounts: vi.fn(),
      listChats: vi.fn(),
    };
    const factory = vi.fn().mockReturnValue(client);
    await expect(connectToBeeper({ baseUrl: 'https://beeper.example', token: 'bad-token' }, factory))
      .rejects.toMatchObject({ kind: 'unauthorized' });
    expect(factory).toHaveBeenCalledOnce();
    expect(client.listAccounts).not.toHaveBeenCalled();
  });
});
