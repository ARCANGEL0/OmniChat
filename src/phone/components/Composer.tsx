import { useState, type FormEvent, type KeyboardEvent } from 'react';

interface ComposerProps {
  chatTitle: string;
  onSend(text: string): Promise<void>;
  draft?: string;
  onDraftChange?(text: string): void;
}

export function Composer({ chatTitle, onSend, draft: controlledDraft, onDraftChange }: ComposerProps) {
  const [internalDraft, setInternalDraft] = useState('');
  const draft = controlledDraft ?? internalDraft;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  function updateDraft(value: string) {
    if (controlledDraft !== undefined) onDraftChange?.(value);
    else setInternalDraft(value);
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    setPending(true);
    setError('');
    try {
      await onSend(text);
      updateDraft('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Message could not be sent');
    } finally {
      setPending(false);
    }
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form className="composer" onSubmit={submit}>
      {error && <p className="form-error" role="alert">{error}. Your draft is still here; try again.</p>}
      <label className="sr-only" htmlFor="message-composer">Message {chatTitle}</label>
      <textarea id="message-composer" rows={1} value={draft} onChange={e => updateDraft(e.target.value)} onKeyDown={keyDown} placeholder={`Message ${chatTitle}`} />
      <button className="send-button" type="submit" disabled={!draft.trim() || pending} aria-label="Send">{pending ? 'Sending…' : 'Send'}</button>
    </form>
  );
}
