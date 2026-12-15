import { describe, expect, it } from 'vitest';
import { buildTranscriptReviewPage, reviewActionAt } from '../src/glasses/pages/TranscriptReviewPage';
import { MENU_REWRITE } from '../src/glasses/menus';
import { assertPageContract } from '../src/glasses/layout';

describe('visible transcript review actions', () => {
  it('always shows Fix with AI and highlights the selected action', () => {
    const page = buildTranscriptReviewPage('Transcript', 0, 2);
    assertPageContract(page);
    const transcript = page.textObject.find(item => item.containerName === 'transcript');
    const actions = page.textObject.find(item => item.containerName === 'review-actions');
    expect(transcript?.isEventCapture).toBe(1);
    expect(actions?.isEventCapture).toBe(0);
    expect(buildTranscriptReviewPage('Transcript', 0, 3).textObject.find(item => item.containerName === 'transcript')?.content).toBe(transcript?.content);
    expect(actions?.content).toContain('Send as text');
    expect(actions?.content).toContain('Send as voice note');
    expect(actions?.content).toContain('▶ Fix with AI');
    expect(actions?.content).toContain('Cancel');
  });

  it('adds AI rewrite with matching visible and native menu actions', () => {
    const page = buildTranscriptReviewPage('Transcript', 0, 2, true);
    assertPageContract(page);
    expect(page.textObject.find(item => item.containerName === 'review-actions')?.content).toContain('▶ Fix with AI');
    expect(page.textObject.find(item => item.containerName === 'review-actions')?.content).toContain('Listen again');
    expect(page.menuObject?.menuItems?.some(item => item.itemID === MENU_REWRITE)).toBe(true);
    expect(reviewActionAt(2, true)).toBe('rewrite');
    expect(reviewActionAt(3, true)).toBe('recordAgain');
    expect(reviewActionAt(4, true)).toBe('cancel');
    expect(reviewActionAt(5, true)).toBe('sendText');
  });

  it('maps each visible action to the existing voice transition', () => {
    expect(reviewActionAt(0)).toBe('sendText');
    expect(reviewActionAt(1)).toBe('audio');
    expect(reviewActionAt(2)).toBe('rewrite');
    expect(reviewActionAt(3)).toBe('recordAgain');
    expect(reviewActionAt(4)).toBe('cancel');
    expect(reviewActionAt(5)).toBe('sendText');
    expect(reviewActionAt(-1)).toBe('cancel');
  });
});
