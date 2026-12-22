const NON_VISUAL_TAGS = new Set([
  'HEAD',
  'LINK',
  'META',
  'NOSCRIPT',
  'SCRIPT',
  'STYLE',
  'TEMPLATE',
  'TITLE',
]);

function escapeCssIdentifier(value: string): string {
  if (typeof globalThis.CSS !== 'undefined' && typeof globalThis.CSS.escape === 'function') {
    return globalThis.CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`);
}

/**
 * Collapses whitespace (including non-breaking spaces and newlines) and trims.
 */
export function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Checks whether an element is visible using HTML attributes, tag semantics,
 * and computed CSS visibility properties on the element and its ancestors.
 *
 * Intentionally avoids bounding-box layout checks so results stay consistent
 * across both browser DOMs and jsdom.
 */
export function isElementVisible(element: Element): boolean {
  const view = element.ownerDocument?.defaultView ?? null;
  let current: Element | null = element;

  while (current !== null) {
    if (NON_VISUAL_TAGS.has(current.tagName.toUpperCase())) {
      return false;
    }

    if (current.hasAttribute('hidden')) {
      return false;
    }

    if (current.getAttribute('aria-hidden')?.toLowerCase() === 'true') {
      return false;
    }

    if (
      current.tagName.toUpperCase() === 'INPUT' &&
      current.getAttribute('type')?.toLowerCase() === 'hidden'
    ) {
      return false;
    }

    if (view && typeof view.getComputedStyle === 'function') {
      const style = view.getComputedStyle(current);
      if (style.display === 'none') {
        return false;
      }
      if (style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
      }
      if (style.opacity === '0') {
        return false;
      }
    }

    current = current.parentElement;
  }

  return true;
}

/**
 * Extracts normalized visible text from an element, skipping hidden subtrees
 * and non-visual tags such as <script>, <style>, and <template>.
 */
export function getVisibleText(element: Element): string {
  if (!isElementVisible(element)) {
    return '';
  }

  const parts: string[] = [];

  function collect(node: Node): void {
    if (node.nodeType === 3 /* Node.TEXT_NODE */) {
      const text = node.textContent;
      if (text) {
        parts.push(text);
      }
      return;
    }

    if (node.nodeType !== 1 /* Node.ELEMENT_NODE */) {
      return;
    }

    const el = node as Element;
    if (!isElementVisible(el)) {
      return;
    }

    for (const child of Array.from(el.childNodes)) {
      collect(child);
    }
  }

  for (const child of Array.from(element.childNodes)) {
    collect(child);
  }

  return normalizeText(parts.join(' '));
}

function isUniqueId(doc: Document, id: string): boolean {
  try {
    const escaped = escapeCssIdentifier(id);
    return doc.querySelectorAll(`#${escaped}`).length === 1;
  } catch {
    return false;
  }
}

/**
 * Generates a deterministic, human-readable CSS selector for evidence reporting.
 * Never throws on detached nodes or unusual attribute values.
 */
export function getElementSelector(element: Element): string {
  const doc = element.ownerDocument;
  const segments: string[] = [];
  let current: Element | null = element;
  const maxDepth = 5;

  while (current !== null && segments.length < maxDepth) {
    const tag = current.tagName.toLowerCase();
    const id = current.getAttribute('id')?.trim() ?? '';

    if (id.length > 0) {
      const idSelector = `#${escapeCssIdentifier(id)}`;
      if (!doc || isUniqueId(doc, id)) {
        segments.unshift(idSelector);
        break;
      }
      segments.unshift(`${tag}${idSelector}`);
    } else {
      const parent: Element | null = current.parentElement;
      if (!parent) {
        segments.unshift(tag);
        break;
      }

      const sameTagSiblings = Array.from(parent.children).filter(
        (sibling) => sibling.tagName === current?.tagName,
      );

      if (sameTagSiblings.length > 1) {
        const index = sameTagSiblings.indexOf(current) + 1;
        segments.unshift(`${tag}:nth-of-type(${index})`);
      } else {
        segments.unshift(tag);
      }
    }

    if (tag === 'body' || tag === 'html') {
      break;
    }

    current = current.parentElement;
  }

  return segments.join(' > ');
}
