import { OmniChatBrand } from './OmniChatBrand';

export function StatusView({ title, message, error = false }: { title: string; message: string; error?: boolean }) {
  return (
    <main className={`status-view${error ? ' error' : ''}`} role={error ? 'alert' : 'status'}>
      <OmniChatBrand compact />
      <h1>{title}</h1>
      <p>{message}</p>
    </main>
  );
}
