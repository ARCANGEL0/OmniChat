import { useEffect, useRef } from 'react';

interface RecordingActionDialogProps {
  onSendAudio(): void;
  onTranscribe(): void;
  onCancel(): void;
}

export function RecordingActionDialog({ onSendAudio, onTranscribe, onCancel }: RecordingActionDialogProps) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="action-dialog" role="dialog" aria-modal="true" aria-labelledby="recording-title">
        <span className="recording-dot" aria-hidden="true" />
        <h2 id="recording-title">Voice note recorded</h2>
        <p>Send the audio now or turn it into text first.</p>
        <button ref={first} type="button" className="primary-button" onClick={onSendAudio}>Send audio</button>
        <button type="button" className="secondary-button" onClick={onTranscribe}>Transcribe</button>
        <button type="button" className="quiet-button" onClick={onCancel}>Cancel recording</button>
      </section>
    </div>
  );
}
