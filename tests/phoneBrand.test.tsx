import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OmniChatBrand } from '../src/phone/components/OmniChatBrand';

describe('OmniChatBrand', () => {
  it('renders the real OmniChat logo asset and wordmark', () => {
    const { container } = render(<OmniChatBrand />);
    const logo = container.querySelector('img')!;
    expect(logo).toHaveAttribute('src', expect.stringContaining('omnichat-icon'));
    expect(logo).toHaveAttribute('alt', '');
    expect(screen.getByText('OMNICHAT')).toBeInTheDocument();
  });

  it('uses compact size when compact prop is set', () => {
    const { container } = render(<OmniChatBrand compact />);
    const logo = container.querySelector('img')!;
    expect(logo).toHaveAttribute('width', '24');
    expect(logo).toHaveAttribute('height', '24');
    expect(container.querySelector('.omnichat-brand')).toHaveClass('compact');
  });

  it('has accessible label', () => {
    render(<OmniChatBrand />);
    expect(screen.getByLabelText('OmniChat')).toBeInTheDocument();
  });
});
