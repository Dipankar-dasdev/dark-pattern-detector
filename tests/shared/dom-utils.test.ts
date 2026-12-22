import { beforeEach, describe, expect, it } from 'vitest';
import {
  getElementSelector,
  getVisibleText,
  isElementVisible,
  normalizeText,
} from '../../src/shared/dom-utils';

describe('normalizeText', () => {
  it('collapses mixed whitespace and trims leading/trailing space', () => {
    expect(normalizeText('  Hello\n\t  world\u00a0here  ')).toBe('Hello world here');
  });

  it('returns an empty string for empty or whitespace-only input', () => {
    expect(normalizeText('')).toBe('');
    expect(normalizeText('   \n\t  ')).toBe('');
  });
});

describe('isElementVisible', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('returns true for an ordinary visible element', () => {
    document.body.innerHTML = '<button id="cta">Buy now</button>';
    const button = document.getElementById('cta');
    expect(button).not.toBeNull();
    expect(isElementVisible(button!)).toBe(true);
  });

  it('returns false for hidden attribute and aria-hidden="true"', () => {
    document.body.innerHTML = `
      <div id="a" hidden>Hidden</div>
      <div id="b" aria-hidden="true">Aria hidden</div>
    `;
    expect(isElementVisible(document.getElementById('a')!)).toBe(false);
    expect(isElementVisible(document.getElementById('b')!)).toBe(false);
  });

  it('returns false for input type="hidden"', () => {
    document.body.innerHTML = '<input id="tok" type="hidden" value="abc" />';
    expect(isElementVisible(document.getElementById('tok')!)).toBe(false);
  });

  it('returns false for display:none, visibility:hidden/collapse, and opacity:0', () => {
    document.body.innerHTML = `
      <div id="d" style="display: none;">D</div>
      <div id="v" style="visibility: hidden;">V</div>
      <div id="c" style="visibility: collapse;">C</div>
      <div id="o" style="opacity: 0;">O</div>
    `;
    expect(isElementVisible(document.getElementById('d')!)).toBe(false);
    expect(isElementVisible(document.getElementById('v')!)).toBe(false);
    expect(isElementVisible(document.getElementById('c')!)).toBe(false);
    expect(isElementVisible(document.getElementById('o')!)).toBe(false);
  });

  it('returns false when an ancestor is hidden', () => {
    document.body.innerHTML = `
      <section style="display: none;">
        <div><span id="child">Nested text</span></div>
      </section>
    `;
    expect(isElementVisible(document.getElementById('child')!)).toBe(false);
  });

  it('returns false for non-visual tags', () => {
    document.body.innerHTML = `
      <script id="s">console.log("x");</script>
      <style id="st">.a { color: red; }</style>
      <template id="t"><p>Template</p></template>
    `;
    expect(isElementVisible(document.getElementById('s')!)).toBe(false);
    expect(isElementVisible(document.getElementById('st')!)).toBe(false);
    expect(isElementVisible(document.getElementById('t')!)).toBe(false);
  });
});

describe('getVisibleText', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('extracts normalized visible text and excludes hidden descendants and scripts', () => {
    document.body.innerHTML = `
      <div id="card">
        Offer <strong>ends</strong>
        <span hidden>secret</span>
        <span style="display:none">ignored</span>
        <script>alert(1)</script>
        soon!
      </div>
    `;
    expect(getVisibleText(document.getElementById('card')!)).toBe('Offer ends soon!');
  });

  it('returns empty string for hidden or empty elements', () => {
    document.body.innerHTML = `
      <div id="empty">   </div>
      <div id="hidden" hidden>Should not appear</div>
    `;
    expect(getVisibleText(document.getElementById('empty')!)).toBe('');
    expect(getVisibleText(document.getElementById('hidden')!)).toBe('');
  });
});

describe('getElementSelector', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('uses #id when the element has a unique id', () => {
    document.body.innerHTML = '<div><button id="submit-btn">Send</button></div>';
    expect(getElementSelector(document.getElementById('submit-btn')!)).toBe('#submit-btn');
  });

  it('escapes special characters in ids safely', () => {
    document.body.innerHTML = '<div id="item:1.2">Test</div>';
    const el = document.getElementById('item:1.2')!;
    const selector = getElementSelector(el);
    expect(selector).toBe('#item\\:1\\.2');
    expect(document.querySelector(selector)).toBe(el);
  });

  it('uses nth-of-type for ordinary sibling elements without ids', () => {
    document.body.innerHTML = `
      <section id="list">
        <p>First</p>
        <p id="target-parent">Second</p>
      </section>
    `;
    const firstParagraph = document.querySelector('#list p')!;
    expect(getElementSelector(firstParagraph)).toBe('#list > p:nth-of-type(1)');
    expect(document.querySelector(getElementSelector(firstParagraph))).toBe(firstParagraph);
  });

  it('handles duplicate ids without stopping prematurely', () => {
    document.body.innerHTML = `
      <div class="a"><span id="dup">One</span></div>
      <div class="b"><span id="dup">Two</span></div>
    `;
    const spans = document.querySelectorAll('#dup');
    expect(spans.length).toBe(2);
    const secondSelector = getElementSelector(spans[1]!);
    expect(secondSelector).toContain('div:nth-of-type(2) > span#dup');
  });

  it('handles detached elements gracefully', () => {
    const detached = document.createElement('button');
    expect(getElementSelector(detached)).toBe('button');
  });
});
