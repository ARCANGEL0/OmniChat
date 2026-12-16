import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const stylesDir = path.resolve(__dirname, '../src/phone/styles');

describe('soft graphite phone theme', () => {
  it('uses black/charcoal palette without navy or cobalt', () => {
    const tokens = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8');
    expect(tokens).toContain('--canvas: #090909');
    expect(tokens).toContain('--surface: #111213');
    expect(tokens).toContain('--accent: #ffffff');
    expect(tokens).not.toContain('#070b14');
    expect(tokens).not.toContain('#6f8cff');
    expect(tokens).not.toContain('--cobalt');
  });

  it('uses off-white ink and grey muted text', () => {
    const tokens = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8');
    expect(tokens).toContain('--ink: #f2f3f4');
    expect(tokens).toContain('--muted: #a0a3a8');
  });

  it('has visible focus indicators', () => {
    const tokens = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8');
    expect(tokens).toContain(':focus-visible');
  });

  it('maintains minimum touch target size', () => {
    const tokens = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8');
    expect(tokens).toContain('min-height: 44px');
  });

  it('app.css has no navy background remnants', () => {
    const app = fs.readFileSync(path.join(stylesDir, 'app.css'), 'utf8');
    expect(app).not.toContain('#070b14');
    expect(app).not.toContain('#0a1220');
  });

  it('conversation.css has no navy background remnants', () => {
    const conv = fs.readFileSync(path.join(stylesDir, 'conversation.css'), 'utf8');
    expect(conv).not.toContain('#0a1220');
  });
});
