import jsQR from 'jsqr';

// Reads QR codes off the main thread, so the camera view never freezes while a frame is searched.
const scope = self as unknown as {
  onmessage: (event: MessageEvent<{ id: number; data: Uint8ClampedArray; width: number; height: number }>) => void;
  postMessage(message: { id: number; text?: string }): void;
};

scope.onmessage = event => {
  const { id, data, width, height } = event.data;
  scope.postMessage({ id, text: jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })?.data });
};
