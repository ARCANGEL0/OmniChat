import { useEffect, useRef } from 'react';

interface MessageActionsProps {
  preview: string;
  canView: boolean;
  canCopy: boolean;
  onReply(): void;
  onView(): void;
  onCopy(): void;
  onClose(): void;
}

/** Long-press sheet for one message: Reply, View, Copy text. */
export function MessageActions({ preview, canView, canCopy, onReply, onView, onCopy, onClose }: MessageActionsProps) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const run = (action: () => void) => () => { action(); onClose(); };
  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Message actions" onClick={event => event.stopPropagation()}>
        <p className="sheet-preview">{preview}</p>
        <button ref={first} type="button" className="quiet-button" onClick={run(onReply)}>Reply</button>
        {canView && <button type="button" className="quiet-button" onClick={run(onView)}>View</button>}
        {canCopy && <button type="button" className="quiet-button" onClick={run(onCopy)}>Copy text</button>}
        <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

/** navigator.clipboard does not copy in the Even WebView; a selected textarea does. */
export function copyText(text: string): void {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try { document.execCommand('copy'); } finally { area.remove(); }
}
