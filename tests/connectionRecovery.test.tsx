import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PhoneApp } from '../src/phone/PhoneApp';

describe('connection recovery', () => {
  it('keeps saved credentials visible after a failed retry', async () => {
    const onConnect = vi.fn().mockRejectedValue(new Error('Server unreachable'));
    render(<PhoneApp isLoading={false} isAuthenticated={false} accounts={[]} chats={[]}
      apiConfig={null} savedApiConfig={{ baseUrl: 'http://192.0.2.10:23373', token: 'saved-token' }}
      speechConfig={null} startupError="Server unreachable" onConnect={onConnect} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />);
    const url = screen.getByLabelText(/beeper server url/i);
    const token = screen.getByLabelText('API token', { selector: 'input' });
    expect(url).toHaveValue('http://192.0.2.10:23373');
    expect(token).toHaveValue('saved-token');
    fireEvent.click(screen.getByRole('button', { name: /test and connect/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server unreachable');
    expect(url).toHaveValue('http://192.0.2.10:23373');
    expect(token).toHaveValue('saved-token');
  });
});
