import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const stylesDir = path.resolve(__dirname, '../src/phone/styles');

describe('graphite and amber phone theme', () => {
  it('uses a graphite palette with one amber accent and no navy or cobalt', () => {
    const tokens = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8');
    expect(tokens).toContain('--canvas: #0b0b0c');
    expect(tokens).toContain('--surface: #141416');
    expect(tokens).toContain('--accent: #f5b74e');
    expect(tokens).not.toContain('#070b14');
    expect(tokens).not.toContain('#6f8cff');
    expect(tokens).not.toContain('--cobalt');
  });

  it('uses off-white ink and grey muted text', () => {
    const tokens = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8');
    expect(tokens).toContain('--ink: #f4f4f5');
    expect(tokens).toContain('--muted: #9a9aa1');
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

  it('keeps every colour in tokens.css, so the other stylesheets cannot drift', () => {
    for (const file of ['app.css', 'navigation.css', 'conversation.css']) {
      const css = fs.readFileSync(path.join(stylesDir, file), 'utf8');
      expect(css, file).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(css, file).not.toMatch(/rgba?\(/i);
    }
  });

  it('turns motion off for people who ask for reduced motion', () => {
    const tokens = fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8');
    expect(tokens).toContain('prefers-reduced-motion: reduce');
  });
});
