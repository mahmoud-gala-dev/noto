import { isSafeLinkHref } from '@noto/core';

/**
 * Tags whose contents are never text the user meant to keep. A pasted document
 * that carries one of these loses it whole, children included.
 */
const DROP_WITH_CHILDREN = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'link',
  'meta',
  'base',
]);

/**
 * Clean HTML before ProseMirror parses it into the document.
 *
 * The schema already refuses nodes it does not know, so this is the second
 * line: it removes the tags that carry code, every event handler attribute,
 * inline style (Word pastes megabytes of it and none of it is ours), and any
 * link or image source that is not http, https or mailto.
 */
export function sanitizePastedHtml(html: string): string {
  if (!html.trim()) return '';
  if (typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const clean = (parent: Element): void => {
    for (const child of Array.from(parent.children)) {
      const tag = child.tagName.toLowerCase();
      if (DROP_WITH_CHILDREN.has(tag)) {
        child.remove();
        continue;
      }
      for (const attribute of Array.from(child.attributes)) {
        const name = attribute.name.toLowerCase();
        if (name.startsWith('on') || name === 'srcdoc' || name === 'style' || name === 'srcset') {
          child.removeAttribute(attribute.name);
          continue;
        }
        if ((name === 'href' || name === 'src' || name === 'xlink:href') && !isSafeLinkHref(attribute.value)) {
          child.removeAttribute(attribute.name);
        }
      }
      clean(child);
    }
  };

  clean(doc.body);
  return doc.body.innerHTML;
}
