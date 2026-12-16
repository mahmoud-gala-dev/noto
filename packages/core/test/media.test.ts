import { describe, expect, it } from 'vitest';
import {
  attachmentStorageKey,
  isSafeLinkHref,
  parseYouTubeUrl,
  safeAttachmentName,
  sniffImageType,
} from '@noto/core';

describe('image type sniffing', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

  it('recognises the four types the editor renders', () => {
    expect(sniffImageType(png)).toBe('image/png');
    expect(sniffImageType(jpeg)).toBe('image/jpeg');
    expect(sniffImageType(gif)).toBe('image/gif');
    expect(sniffImageType(webp)).toBe('image/webp');
  });

  it('refuses SVG, HTML and short input, whatever the file is called', () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(sniffImageType(svg)).toBeNull();
    expect(sniffImageType(new TextEncoder().encode('<!doctype html><html>'))).toBeNull();
    expect(sniffImageType(new Uint8Array([0x89]))).toBeNull();
  });
});

describe('youtube parsing', () => {
  it('accepts the shapes people actually paste', () => {
    for (const input of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'youtu.be/dQw4w9WgXcQ',
    ]) {
      const embed = parseYouTubeUrl(input);
      expect(embed?.id).toBe('dQw4w9WgXcQ');
      expect(embed?.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1');
    }
  });

  it('refuses anything else, including a lookalike host and a javascript scheme', () => {
    for (const input of [
      'https://www.youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'javascript:alert(1)//youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/playlist?list=PL123',
      'https://www.youtube.com/watch?v=short',
      'https://vimeo.com/12345',
      'not a url at all',
      '',
    ]) {
      expect(parseYouTubeUrl(input)).toBeNull();
    }
  });
});

describe('links', () => {
  it('allows http, https, mailto and relative paths', () => {
    expect(isSafeLinkHref('https://example.com')).toBe(true);
    expect(isSafeLinkHref('http://example.com/a?b=1')).toBe(true);
    expect(isSafeLinkHref('mailto:someone@example.com')).toBe(true);
    expect(isSafeLinkHref('/docs/page')).toBe(true);
  });

  it('refuses script and data schemes', () => {
    for (const href of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,<script>x</script>', 'vbscript:x', 'file:///etc/passwd']) {
      expect(isSafeLinkHref(href)).toBe(false);
    }
  });
});

describe('attachment names', () => {
  it('reduces a path to a base name and strips control characters', () => {
    expect(safeAttachmentName('../../etc/passwd')).toBe('passwd');
    expect(safeAttachmentName('C:\\Users\\me\\shot.png')).toBe('shot.png');
    expect(safeAttachmentName('..hidden')).toBe('hidden');
    expect(safeAttachmentName('a\u0000b\u001fc.txt')).toBe('abc.txt');
    expect(safeAttachmentName('')).toBe('file');
  });

  it('is content addressed', () => {
    const key = attachmentStorageKey('abc123', '../my shot.png');
    expect(key).toBe('abc123/my_shot.png');
    expect(attachmentStorageKey('abc123', 'x.png')).not.toBe(attachmentStorageKey('def456', 'x.png'));
  });
});
