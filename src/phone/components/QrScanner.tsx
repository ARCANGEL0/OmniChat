import { useEffect, useRef, useState } from 'react';
import { readCodeAt } from '../qrDecoder';

export interface QrScannerProps {
  onCode(code: string): void;
  /** The live camera isn't available in this web view; the caller can take a photo instead. */
  onUnavailable(): void;
  onCancel(): void;
  openCamera?(): Promise<MediaStream>;
  readCode?(video: HTMLVideoElement): Promise<string | undefined>;
  /** Milliseconds between frames. */
  every?: number;
}

const PAIRING_PREFIX = 'omnichat-pair:';
// Frames are read at this size: plenty for a QR code on a laptop screen, and quick to search.
const FRAME_SIZE = 640;

export function openBackCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new DOMException('No live camera in this view', 'NotSupportedError'));
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
}

export function readVideoFrame(video: HTMLVideoElement): Promise<string | undefined> {
  return readCodeAt(video, video.videoWidth, video.videoHeight, FRAME_SIZE);
}

/** Why the live camera didn't start, in words, plus the facts needed to look into it. */
export function describeRefusal(error: unknown): { message: string; details: string } {
  const name = error instanceof Error || error instanceof DOMException ? error.name : 'Error';
  const message =
    name === 'NotSupportedError' || name === 'TypeError' ? "This version of the Even app doesn't give OmniChat a live camera."
      : name === 'NotAllowedError' || name === 'SecurityError' ? "The Even app didn't let OmniChat use the camera live."
        : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'No camera was found on this phone.'
          : name === 'NotReadableError' || name === 'AbortError' ? 'The camera is busy in another app.'
            : "The live camera didn't start.";
  const secure = typeof window !== 'undefined' && window.isSecureContext ? 'secure page' : 'not a secure page';
  const api = typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' ? 'camera API present' : 'camera API missing';
  return { message, details: `${name} · ${secure} · ${api}` };
}

/** The phone camera, live, until it sees an OmniChat pairing code. */
export function QrScanner({ onCode, onUnavailable, onCancel, openCamera = openBackCamera, readCode = readVideoFrame, every = 150 }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handlers = useRef({ onCode, onUnavailable });
  handlers.current = { onCode, onUnavailable };
  const [notice, setNotice] = useState('Looking for the code…');
  const [refused, setRefused] = useState<{ message: string; details: string } | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    openCamera().then(async stream => {
      if (!active) return stream.getTracks().forEach(track => track.stop());
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Autoplay refused: the frames still arrive, the preview just starts on the next tap.
        }
      }
      const look = async () => {
        if (!active || !videoRef.current) return;
        const text = await readCode(videoRef.current).catch(() => undefined);
        if (!active) return;
        if (text?.startsWith(PAIRING_PREFIX)) {
          active = false;
          stopCamera();
          handlers.current.onCode(text);
          return;
        }
        if (text) setNotice("That QR code isn't from OmniChat Bridge.");
        timer = setTimeout(look, every);
      };
      void look();
    }, error => {
      // Say so instead of opening the photo camera unasked: the person decides.
      if (active) setRefused(describeRefusal(error));
    });
    return () => {
      active = false;
      clearTimeout(timer);
      stopCamera();
    };
  }, [openCamera, readCode, every]);

  const cancel = () => {
    stopCamera();
    onCancel();
  };

  if (refused) {
    return (
      <div className="setup-form">
        <p className="form-error" role="alert">{refused.message}</p>
        <p className="setup-footnote">Details: {refused.details}</p>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={() => handlers.current.onUnavailable()}>Take a photo instead</button>
          <button type="button" className="quiet-button" onClick={cancel}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="setup-form">
      <p className="setup-code-hint">Point your phone at the QR code in OmniChat Bridge.</p>
      <div className="setup-scanner">
        <video ref={videoRef} muted playsInline autoPlay aria-label="Camera" />
        <span className="scanner-frame" aria-hidden="true">
          <span className="scanner-corner" />
          <span className="scanner-corner" />
          <span className="scanner-corner" />
          <span className="scanner-corner" />
        </span>
      </div>
      <p className="setup-footnote" role="status">{notice}</p>
      <div className="form-actions">
        <button type="button" className="quiet-button" onClick={cancel}>Cancel</button>
      </div>
    </div>
  );
}
