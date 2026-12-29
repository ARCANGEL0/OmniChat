import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SetupScreen } from '../src/phone/screens/SetupScreen';
import { PhoneApp } from '../src/phone/PhoneApp';
import { connectionStatus, type Connection } from '../src/phone/connectionStatus';

describe('pairing setup', () => {
  it('pairs with a typed code', async () => {
    const onPair = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onPair={onPair} onDemo={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/type the code/i), { target: { value: 'abcd efgh' } });
    fireEvent.click(screen.getByRole('button', { name: /^pair$/i }));
    await waitFor(() => expect(onPair).toHaveBeenCalledWith('abcd efgh'));
  });

  it('pairs with a scanned code', async () => {
    const onPair = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onPair={onPair} onDemo={vi.fn()} onScan={async () => 'omnichat-pair:v1:CODE'} />);
    fireEvent.click(screen.getByRole('button', { name: /scan pairing code/i }));
    await waitFor(() => expect(onPair).toHaveBeenCalledWith('omnichat-pair:v1:CODE'));
  });

  it('explains a scan that found no code, and pairing errors', async () => {
    const onPair = vi.fn().mockRejectedValue(new Error('That is not an OmniChat pairing code'));
    render(<SetupScreen onPair={onPair} onDemo={vi.fn()} onScan={async () => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /scan pairing code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no pairing code found/i);
    fireEvent.change(screen.getByLabelText(/type the code/i), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: /^pair$/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('That is not an OmniChat pairing code'));
  });

  it('opens the demo', async () => {
    const onDemo = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onPair={vi.fn()} onDemo={onDemo} />);
    fireEvent.click(screen.getByRole('button', { name: /try the demo/i }));
    await waitFor(() => expect(onDemo).toHaveBeenCalled());
  });

  it('hides the direct server form unless the build offers it', () => {
    render(<SetupScreen onPair={vi.fn()} onDemo={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /connect to a beeper server directly/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/beeper server url/i)).not.toBeInTheDocument();
  });

  it('shows the download address to copy, not a link', () => {
    render(<SetupScreen onPair={vi.fn()} onDemo={vi.fn()} />);
    expect(screen.getByLabelText('Download address')).toHaveValue('omni-relay.arcangelo.net/get');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('connection status', () => {
  it('names what keeps messages from coming through', () => {
    expect(connectionStatus({ mode: 'relay', relay: 'ready', beeper: 'ok' }).tone).toBe('connected');
    expect(connectionStatus({ mode: 'relay', relay: 'ready', beeper: 'ok' }).notice).toBeUndefined();
    expect(connectionStatus({ mode: 'relay', relay: 'waiting' }).notice).toMatch(/computer is offline/i);
    expect(connectionStatus({ mode: 'relay', relay: 'paused' })).toMatchObject({ tone: 'offline', label: 'Relay paused' });
    expect(connectionStatus({ mode: 'relay', relay: 'ready', beeper: 'signed-out' }).notice).toMatch(/sign in/i);
    expect(connectionStatus({ mode: 'demo' })).toMatchObject({ tone: 'connected', label: 'Demo' });
  });

  it('keeps a first pairing on the setup screen and shows why it failed', async () => {
    function Harness() {
      const [connection, setConnection] = useState<Connection>({ mode: 'none' });
      const onPair = async () => {
        setConnection({ mode: 'relay', relay: 'waiting' });
        await new Promise(resolve => setTimeout(resolve, 20));
        setConnection({ mode: 'none' });
        throw new Error('Your computer is offline.');
      };
      return <PhoneApp isLoading={false} isAuthenticated={false} accounts={[]} chats={[]} apiConfig={null} speechConfig={null}
        connection={connection} onPair={onPair} onConnect={vi.fn()} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />;
    }
    render(<Harness />);
    fireEvent.change(screen.getByLabelText(/type the code/i), { target: { value: 'abcd efgh' } });
    fireEvent.click(screen.getByRole('button', { name: /^pair$/i }));
    expect(screen.queryByRole('heading', { name: /waiting for your computer/i })).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Your computer is offline.');
  });

  it('waits for the computer instead of asking a paired phone to pair again', () => {
    render(<PhoneApp isLoading={false} isAuthenticated={false} accounts={[]} chats={[]} apiConfig={null} speechConfig={null}
      startupError="Your computer is offline." connection={{ mode: 'relay', relay: 'waiting' }} onConnect={vi.fn()} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /waiting for your computer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /unpair this phone/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /scan pairing code/i })).not.toBeInTheDocument();
  });
});
