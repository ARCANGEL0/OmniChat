import { OmniChatBrand } from './OmniChatBrand';

interface StatusViewProps {
  title: string;
  message: string;
  error?: boolean;
  action?: { label: string; onClick(): void };
}

export function StatusView({ title, message, error = false, action }: StatusViewProps) {
  return (
    <main className={`status-view${error ? ' error' : ''}`} role={error ? 'alert' : 'status'}>
      <OmniChatBrand compact />
      <h1>{title}</h1>
      <p>{message}</p>
      {action && <button type="button" className="secondary-button" onClick={action.onClick}>{action.label}</button>}
    </main>
  );
}
