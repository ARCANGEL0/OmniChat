import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ReplyTarget } from '../../state/appStore';
import { Icon } from './Icon';

interface ComposerProps {
  chatTitle: string;
  onSend(text: string): Promise<void>;
  draft?: string;
  onDraftChange?(text: string): void;
  replyTarget?: ReplyTarget;
  onClearReply?(): void;
}

/** Rows the field grows to before it scrolls. */
const MAX_ROWS = 5;

export function Composer({ chatTitle, onSend, draft: controlledDraft, onDraftChange, replyTarget, onClearReply }: ComposerProps) {
  const [internalDraft, setInternalDraft] = useState('');
  const draft = controlledDraft ?? internalDraft;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    const line = parseFloat(getComputedStyle(element).lineHeight) || 22;
    element.style.height = `${Math.min(element.scrollHeight, line * MAX_ROWS + 22)}px`;
  }, [draft]);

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
      {replyTarget && <div className="reply-preview">
        <div><strong>Replying to {replyTarget.senderName}</strong><p>{replyTarget.text}</p></div>
        <button type="button" className="reply-clear" aria-label="Clear reply" onClick={onClearReply}><Icon name="close" /></button>
      </div>}
      <div className="composer-row">
        <label className="sr-only" htmlFor="message-composer">Message {chatTitle}</label>
        <textarea ref={field} id="message-composer" rows={1} value={draft} onChange={e => updateDraft(e.target.value)} onKeyDown={keyDown} placeholder={`Message ${chatTitle}`} />
        <button className="send-button" type="submit" disabled={!draft.trim() || pending} aria-label="Send" aria-busy={pending}>
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}
