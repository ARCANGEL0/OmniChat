import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SetupScreen } from '../src/phone/screens/SetupScreen';
import type { QrScannerProps } from '../src/phone/components/QrScanner';
import { PhoneApp } from '../src/phone/PhoneApp';
import { connectionStatus, type Connection } from '../src/phone/connectionStatus';

const CODE = 'MRSW-MZ3I-NFVG-W3DN-NZXX-A4LS';
const never = () => new Promise<void>(() => undefined);

/** Stands in for the camera: reads a code at once, or says the live camera isn't available. */
function scannerThat(result: { code: string } | 'unavailable') {
  return function FakeScanner({ onCode, onUnavailable }: QrScannerProps) {
    useEffect(() => { if (result === 'unavailable') onUnavailable(); else onCode(result.code); }, []);
    return <p>Camera</p>;
  };
}

describe('pairing setup', () => {
  it('pairs with a code shown on the phone', () => {
    const onPairByCode = vi.fn(never);
    render(<SetupScreen onPair={vi.fn()} onPairByCode={onPairByCode} onDemo={vi.fn()} createCode={() => CODE} />);
    fireEvent.click(screen.getByRole('button', { name: /pair with a code/i }));
    const code = screen.getByLabelText('Pairing code');
    expect(code).toHaveTextContent('MRSW-MZ3I-NFVG');
    expect(code).toHaveTextContent('W3DN-NZXX-A4LS');
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for your computer…');
    expect(onPairByCode).toHaveBeenCalledWith(CODE, expect.any(AbortSignal));
  });

  it('cancels a code pairing', async () => {
    let signal: AbortSignal | undefined;
    const onPairByCode = vi.fn((_code: string, given: AbortSignal) => {
      signal = given;
      return new Promise<void>((_, reject) => given.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
    });
    render(<SetupScreen onPair={vi.fn()} onPairByCode={onPairByCode} onDemo={vi.fn()} createCode={() => CODE} />);
    fireEvent.click(screen.getByRole('button', { name: /pair with a code/i }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(signal?.aborted).toBe(true);
    expect(await screen.findByRole('button', { name: /pair with a code/i })).toBeInTheDocument();
    expect(screen.queryByLabelText('Pairing code')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows why a code pairing failed', async () => {
    const onPairByCode = vi.fn().mockRejectedValue(new Error('Can’t reach the OmniChat relay. Check your internet connection.'));
    render(<SetupScreen onPair={vi.fn()} onPairByCode={onPairByCode} onDemo={vi.fn()} createCode={() => CODE} />);
    fireEvent.click(screen.getByRole('button', { name: /pair with a code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Can’t reach the OmniChat relay.');
    expect(screen.getByRole('button', { name: /pair with a code/i })).toBeInTheDocument();
  });

  it('no longer asks the phone to type a code', () => {
    render(<SetupScreen onPair={vi.fn()} onPairByCode={vi.fn()} onDemo={vi.fn()} />);
    expect(screen.queryByLabelText(/type the code/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /code/i })).not.toBeInTheDocument();
  });

  it('makes a fresh 24-character code each time', () => {
    const onPairByCode = vi.fn(never);
    render(<SetupScreen onPair={vi.fn()} onPairByCode={onPairByCode} onDemo={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /pair with a code/i }));
    expect(onPairByCode.mock.calls[0][0]).toMatch(/^([A-Z2-7]{4}-){5}[A-Z2-7]{4}$/);
  });

  it('scans live and pairs as soon as the code is read', async () => {
    const onPair = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onPair={onPair} onPairByCode={vi.fn()} onDemo={vi.fn()} LiveScanner={scannerThat({ code: 'omnichat-pair:v1:CODE' })} />);
    fireEvent.click(screen.getByRole('button', { name: /scan qr code/i }));
    await waitFor(() => expect(onPair).toHaveBeenCalledWith('omnichat-pair:v1:CODE'));
  });

  it('takes a photo instead when the live camera is not available', async () => {
    const onPair = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onPair={onPair} onPairByCode={vi.fn()} onDemo={vi.fn()} LiveScanner={scannerThat('unavailable')} scanPhoto={async () => 'omnichat-pair:v1:CODE'} />);
    fireEvent.click(screen.getByRole('button', { name: /scan qr code/i }));
    await waitFor(() => expect(onPair).toHaveBeenCalledWith('omnichat-pair:v1:CODE'));
  });

  it('explains a photo that had no code in it', async () => {
    render(<SetupScreen onPair={vi.fn()} onPairByCode={vi.fn()} onDemo={vi.fn()} LiveScanner={scannerThat('unavailable')} scanPhoto={async () => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /scan qr code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No pairing code found. Hold the phone steady with the whole code in view.');
  });

  it('tells the computer side what to do', () => {
    render(<SetupScreen onPair={vi.fn()} onPairByCode={vi.fn()} onDemo={vi.fn()} />);
    expect(screen.getByText(/open this address in a browser/i)).toHaveTextContent('On that computer, open this address in a browser to download OmniChat Bridge:');
    expect(screen.getByText(/then extract the zip/i)).toHaveTextContent('Then extract the zip and run server.py (or double-click Start OmniChat Bridge).');
    expect(screen.getByText(/sign in to Beeper, then choose/i)).toHaveTextContent('In the Bridge, sign in to Beeper, then choose the same way to pair as here.');
  });

  it('opens the demo', async () => {
    const onDemo = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onPair={vi.fn()} onPairByCode={vi.fn()} onDemo={onDemo} />);
    fireEvent.click(screen.getByRole('button', { name: /try the demo/i }));
    await waitFor(() => expect(onDemo).toHaveBeenCalled());
  });

  it('hides the direct server form unless the build offers it', () => {
    render(<SetupScreen onPair={vi.fn()} onPairByCode={vi.fn()} onDemo={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /connect to a beeper server directly/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/beeper server url/i)).not.toBeInTheDocument();
  });

  it('shows the download address to copy, and a link to the download page', () => {
    render(<SetupScreen onPair={vi.fn()} onPairByCode={vi.fn()} onDemo={vi.fn()} />);
    expect(screen.getByLabelText('Download address')).toHaveValue('omni-relay.arcangelo.net/get');
    const link = screen.getByRole('link', { name: 'Open download page' });
    expect(link).toHaveAttribute('href', 'https://omni-relay.arcangelo.net/get');
    expect(link).toHaveAttribute('target', '_blank');
  });
});

describe('connection status', () => {
  it('names what keeps messages from coming through', () => {
    expect(connectionStatus({ mode: 'relay', relay: 'ready', beeper: 'ok' }).tone).toBe('connected');
    expect(connectionStatus({ mode: 'relay', relay: 'ready', beeper: 'ok' }).notice).toBeUndefined();
    expect(connectionStatus({ mode: 'relay', relay: 'waiting' }).notice).toMatch(/computer is offline/i);
    expect(connectionStatus({ mode: 'relay', relay: 'paused' })).toMatchObject({ tone: 'offline', label: 'Relay paused' });
    expect(connectionStatus({ mode: 'relay', relay: 'ready', beeper: 'signed-out' }).notice).toBe('Sign in to Beeper in OmniChat Bridge on your computer.');
    expect(connectionStatus({ mode: 'demo' })).toMatchObject({ tone: 'connected', label: 'Demo' });
  });

  it('keeps a first pairing on the setup screen and shows why it failed', async () => {
    function Harness() {
      const [connection, setConnection] = useState<Connection>({ mode: 'none' });
      const onPairByCode = async () => {
        setConnection({ mode: 'relay', relay: 'waiting' });
        await new Promise(resolve => setTimeout(resolve, 20));
        setConnection({ mode: 'none' });
        throw new Error('Your computer is offline.');
      };
      return <PhoneApp isLoading={false} isAuthenticated={false} accounts={[]} chats={[]} apiConfig={null} speechConfig={null}
        connection={connection} onPairByCode={onPairByCode} onConnect={vi.fn()} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /pair with a code/i }));
    expect(screen.queryByRole('heading', { name: /waiting for your computer/i })).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Your computer is offline.');
  });

  it('waits for the computer instead of asking a paired phone to pair again', () => {
    render(<PhoneApp isLoading={false} isAuthenticated={false} accounts={[]} chats={[]} apiConfig={null} speechConfig={null}
      startupError="Your computer is offline." connection={{ mode: 'relay', relay: 'waiting' }} onConnect={vi.fn()} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />);
    expect(screen.getByRole('heading', { name: /waiting for your computer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /unpair this phone/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /scan qr code/i })).not.toBeInTheDocument();
  });
});
