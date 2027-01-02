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
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new Error('No live camera here'));
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
}

export function readVideoFrame(video: HTMLVideoElement): Promise<string | undefined> {
  return readCodeAt(video, video.videoWidth, video.videoHeight, FRAME_SIZE);
}

/** The phone camera, live, until it sees an OmniChat pairing code. */
export function QrScanner({ onCode, onUnavailable, onCancel, openCamera = openBackCamera, readCode = readVideoFrame, every = 150 }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handlers = useRef({ onCode, onUnavailable });
  handlers.current = { onCode, onUnavailable };
  const [notice, setNotice] = useState('Looking for the code…');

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
    }, () => {
      if (active) handlers.current.onUnavailable();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      stopCamera();
    };
  }, [openCamera, readCode, every]);

  return (
    <div className="setup-form">
      <p className="setup-code-hint">Point your phone at the QR code in OmniChat Bridge.</p>
      <div className="setup-scanner">
        <video ref={videoRef} muted playsInline autoPlay aria-label="Camera" />
      </div>
      <p className="setup-footnote" role="status">{notice}</p>
      <div className="form-actions">
        <button type="button" className="quiet-button" onClick={() => { stopCamera(); onCancel(); }}>Cancel</button>
      </div>
    </div>
  );
}
