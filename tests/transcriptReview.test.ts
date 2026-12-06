import { describe, expect, it } from 'vitest';
import { buildTranscriptReviewPage, reviewActionAt } from '../src/glasses/pages/TranscriptReviewPage';
import { assertPageContract } from '../src/glasses/layout';

describe('visible transcript review actions', () => {
  it('shows all four actions and highlights the selected one', () => {
    const page = buildTranscriptReviewPage('Transcript', 0, 2);
    assertPageContract(page);
    const actions = page.textObject.find(item => item.containerName === 'review-actions');
    expect(actions?.isEventCapture).toBe(1);
    expect(actions?.content).toContain('Send as text');
    expect(actions?.content).toContain('Send as voice note');
    expect(actions?.content).toContain('▶ Listen again');
    expect(actions?.content).toContain('Cancel');
  });

  it('maps each visible action to the existing voice transition', () => {
    expect(reviewActionAt(0)).toBe('sendText');
    expect(reviewActionAt(1)).toBe('audio');
    expect(reviewActionAt(2)).toBe('recordAgain');
    expect(reviewActionAt(3)).toBe('cancel');
    expect(reviewActionAt(4)).toBe('sendText');
    expect(reviewActionAt(-1)).toBe('cancel');
  });
});
