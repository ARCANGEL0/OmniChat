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

  it('says why the live camera is refused, and only takes a photo if asked', async () => {
    const onUnavailable = vi.fn();
    const openCamera = vi.fn(async () => { throw new DOMException('denied', 'NotAllowedError'); });
    render(<QrScanner onCode={vi.fn()} onUnavailable={onUnavailable} onCancel={vi.fn()} openCamera={openCamera} readCode={vi.fn()} every={1} />);
    expect(await screen.findByRole('alert')).toHaveTextContent("The Even app didn't let OmniChat use the camera live.");
    expect(screen.getByText(/NotAllowedError/)).toBeInTheDocument();
    expect(onUnavailable).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Take a photo instead' }));
    expect(onUnavailable).toHaveBeenCalled();
  });

  it('says when the Even app has no live camera at all', async () => {
    const openCamera = vi.fn(async () => { throw new TypeError('No live camera here'); });
    render(<QrScanner onCode={vi.fn()} onUnavailable={vi.fn()} onCancel={vi.fn()} openCamera={openCamera} readCode={vi.fn()} every={1} />);
    expect(await screen.findByRole('alert')).toHaveTextContent("This version of the Even app doesn't give OmniChat a live camera.");
  });

  it('frames the camera with four corner brackets', async () => {
    const camera = fakeCamera();
    const { container } = render(<QrScanner onCode={vi.fn()} onUnavailable={vi.fn()} onCancel={vi.fn()} openCamera={camera.open} readCode={vi.fn(async () => undefined)} every={1} />);
    await waitFor(() => expect(camera.open).toHaveBeenCalled());
    expect(container.querySelectorAll('.scanner-corner')).toHaveLength(4);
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
