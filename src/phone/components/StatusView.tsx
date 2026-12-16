import { OmniChatBrand } from './OmniChatBrand';

export function StatusView({ title, message, error = false }: { title: string; message: string; error?: boolean }) {
  return <main className="status-view" role={error ? 'alert' : 'status'}><OmniChatBrand compact /><div className="status-indicator" aria-hidden="true" /><h1>{title}</h1><p>{message}</p></main>;
}
