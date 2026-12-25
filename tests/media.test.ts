import { describe, expect, it } from 'vitest';
import { fileTypeLabel, formatBytes, formatDuration, mediaFor, mediaPreview } from '../src/domain/media';
import type { BeeperMessage } from '../src/services/beeperClient';

const message = (patch: Partial<BeeperMessage>): BeeperMessage => ({
  id: 'm', chatID: 'c', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-12-25T10:00:00Z',
  sortKey: '1', type: 'TEXT', text: '', isSender: false, ...patch,
});

describe('media classification', () => {
  it('formats durations as MM:SS under an hour and HH:MM:SS from an hour', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(59.6)).toBe('01:00');
    expect(formatDuration(83)).toBe('01:23');
    expect(formatDuration(3725)).toBe('01:02:05');
    expect(formatDuration(undefined)).toBeUndefined();
  });

  it('labels files by extension, falling back to the MIME type', () => {
    expect(fileTypeLabel('app-release.apk')).toBe('APK');
    expect(fileTypeLabel('Report.PDF')).toBe('PDF');
    expect(fileTypeLabel(undefined, 'application/pdf')).toBe('PDF');
    expect(fileTypeLabel(undefined, undefined)).toBe('File');
    expect(formatBytes(1_258_291)).toBe('1.2 MB');
    expect(formatBytes(900)).toBe('900 B');
  });

  it('classifies Beeper attachment types, flags, and MIME types', () => {
    expect(mediaFor(message({ type: 'IMAGE', attachments: [{ id: '1', type: 'img', srcURL: 'mxc://a' }] }))?.kind).toBe('image');
    expect(mediaFor(message({ attachments: [{ id: '1', type: 'img', isGif: true }] }))?.kind).toBe('gif');
    expect(mediaFor(message({ attachments: [{ id: '1', type: 'img', isSticker: true }] }))?.kind).toBe('sticker');
    expect(mediaFor(message({ attachments: [{ id: '1', type: 'video', duration: 12 }] }))).toMatchObject({ kind: 'video', durationLabel: '00:12' });
    expect(mediaFor(message({ attachments: [{ id: '1', type: 'audio', isVoiceNote: true, duration: 83 }] }))).toMatchObject({ kind: 'voice', durationLabel: '01:23' });
    expect(mediaFor(message({ attachments: [{ id: '1', type: 'audio', fileName: 'song.mp3', duration: 3725 }] }))).toMatchObject({ kind: 'audio', durationLabel: '01:02:05' });
    expect(mediaFor(message({ attachments: [{ id: '1', type: 'unknown', fileName: 'app-release.apk', fileSize: 25_270_000 }] })))
      .toMatchObject({ kind: 'file', name: 'app-release.apk', typeLabel: 'APK', sizeLabel: '24.1 MB' });
    expect(mediaFor(message({ text: 'Hello' }))).toBeUndefined();
  });

  it('recognises view-once media and never exposes its asset', () => {
    const info = mediaFor(message({ attachments: [{ id: '1', type: 'img', srcURL: 'mxc://secret', viewOnce: true }] }));
    expect(info?.kind).toBe('viewOnce');
    expect(info?.attachment).toBeUndefined();
  });

  it('keeps the caption separate from the media and drops the [media] placeholder', () => {
    expect(mediaFor(message({ text: 'Look at this view', attachments: [{ id: '1', type: 'img' }] }))?.caption).toBe('Look at this view');
    expect(mediaFor(message({ attachments: [{ id: '1', type: 'img' }] }))?.caption).toBe('');
  });

  it('describes media for chat-list previews', () => {
    expect(mediaPreview(message({ text: 'Look', attachments: [{ id: '1', type: 'img' }] }))).toBe('Photo · Look');
    expect(mediaPreview(message({ attachments: [{ id: '1', type: 'audio', isVoiceNote: true, duration: 83 }] }))).toBe('Voice message · 01:23');
    expect(mediaPreview(message({ attachments: [{ id: '1', type: 'unknown', fileName: 'Report.pdf' }] }))).toBe('Report.pdf');
    expect(mediaPreview(message({ text: 'Plain text' }))).toBe('Plain text');
  });
});
