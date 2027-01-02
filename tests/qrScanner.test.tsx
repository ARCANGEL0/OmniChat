import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QrScanner } from '../src/phone/components/QrScanner';
import { base64ToBlob, scanPhoto } from '../src/phone/scanPairingCode';

function fakeCamera() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { track, open: vi.fn(async () => stream) };
}

beforeEach(() => {
  // jsdom has no media playback.
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
});

describe('live QR scanner', () => {
  it('keeps scanning until it sees an OmniChat code, then stops the camera', async () => {
    const camera = fakeCamera();
    const frames = [undefined, 'https://example.test/menu', 'omnichat-pair:v1:AAAA'];
    const readCode = vi.fn(async () => frames.shift());
    const onCode = vi.fn();
    render(<QrScanner onCode={onCode} onUnavailable={vi.fn()} onCancel={vi.fn()} openCamera={camera.open} readCode={readCode} every={1} />);
    await waitFor(() => expect(onCode).toHaveBeenCalledWith('omnichat-pair:v1:AAAA'));
    expect(readCode).toHaveBeenCalledTimes(3);
    expect(camera.track.stop).toHaveBeenCalled();
  });

  it('says when a QR code is not from OmniChat Bridge', async () => {
    const camera = fakeCamera();
    const readCode = vi.fn(async () => 'https://example.test/menu');
    render(<QrScanner onCode={vi.fn()} onUnavailable={vi.fn()} onCancel={vi.fn()} openCamera={camera.open} readCode={readCode} every={1} />);
    expect(await screen.findByText("That QR code isn't from OmniChat Bridge.")).toBeInTheDocument();
  });

  it('asks for the photo way when the live camera is not available', async () => {
    const onUnavailable = vi.fn();
    const openCamera = vi.fn(async () => { throw new DOMException('denied', 'NotAllowedError'); });
    render(<QrScanner onCode={vi.fn()} onUnavailable={onUnavailable} onCancel={vi.fn()} openCamera={openCamera} readCode={vi.fn()} every={1} />);
    await waitFor(() => expect(onUnavailable).toHaveBeenCalled());
  });

  it('stops the camera when cancelled', async () => {
    const camera = fakeCamera();
    const onCancel = vi.fn();
    render(<QrScanner onCode={vi.fn()} onUnavailable={vi.fn()} onCancel={onCancel} openCamera={camera.open} readCode={vi.fn(async () => undefined)} every={1} />);
    await waitFor(() => expect(camera.open).toHaveBeenCalled());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(onCancel).toHaveBeenCalled();
    expect(camera.track.stop).toHaveBeenCalled();
  });

  it('shows where to point the phone while it looks', async () => {
    const camera = fakeCamera();
    render(<QrScanner onCode={vi.fn()} onUnavailable={vi.fn()} onCancel={vi.fn()} openCamera={camera.open} readCode={vi.fn(async () => undefined)} every={1} />);
    expect(screen.getByText('Point your phone at the QR code in OmniChat Bridge.')).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent('Looking for the code…');
  });
});

describe('photo fallback', () => {
  it('turns the photo into the same bytes', async () => {
    const blob = await base64ToBlob(btoa('hello'), 'image/jpeg');
    expect(blob.size).toBe(5);
    expect(blob.type).toBe('image/jpeg');
  });

  it('reads the photo small first and never at full size', async () => {
    const sizes: number[] = [];
    const code = await scanPhoto({
      capture: async () => ({ base64: btoa('photo'), mimeType: 'image/jpeg' }),
      open: async () => ({ width: 4032, height: 3024, close: vi.fn() }) as unknown as ImageBitmap,
      readAt: async (_image, maxSide) => { sizes.push(maxSide); return maxSide === 960 ? 'omnichat-pair:v1:AAAA' : undefined; },
    });
    expect(code).toBe('omnichat-pair:v1:AAAA');
    expect(sizes).toEqual([640, 960]);
  });

  it('gives nothing back when the photo was cancelled', async () => {
    const readAt = vi.fn();
    expect(await scanPhoto({ capture: async () => null, readAt })).toBeUndefined();
    expect(readAt).not.toHaveBeenCalled();
  });
});
