import { beforeEach, describe, expect, it } from 'vitest';
import { confirmshamingRule } from '../../src/engine/rules/confirmshaming';

describe('confirmshamingRule', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Positive cases
  it('flags self-deprecating opt-out button text with high confidence', () => {
    document.body.innerHTML =
      '<button id="decline">No, I prefer paying full price</button>';

    const findings = confirmshamingRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('confirmshaming');
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#decline');
    expect(findings[0]?.evidence.snippet).toBe('No, I prefer paying full price');
    expect(findings[0]?.evidence.detail).toContain('self-deprecating');
    expect(findings[0]?.explanation.length).toBeGreaterThan(0);
  });

  it('flags explicit rejection of savings on a link control', () => {
    document.body.innerHTML =
      '<a href="#close" id="opt-out">I hate saving money</a>';

    const findings = confirmshamingRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#opt-out');
  });

  it('flags guilt-framing decline text on input[type="button"]', () => {
    document.body.innerHTML =
      '<input id="skip-btn" type="button" value="No thanks, I would rather pay more" />';

    const findings = confirmshamingRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#skip-btn');
    expect(findings[0]?.evidence.snippet).toBe('No thanks, I would rather pay more');
  });

  it('flags softer FOMO/pass-on-benefit wording with medium confidence', () => {
    document.body.innerHTML =
      '<button role="button" id="pass">I\'ll pass on my discount</button>';

    const findings = confirmshamingRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('medium');
  });

  it('boosts medium-confidence wording to high when paired with a companion action inside a dialog', () => {
    document.body.innerHTML = `
      <dialog open>
        <button id="accept">Get 20% off</button>
        <button id="pass">I'll pass on my discount</button>
      </dialog>
    `;

    const findings = confirmshamingRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('inside a dialog/form prompt');
  });

  // Negative cases (false-positive prevention)
  it('does not flag polite, neutral decline options or neutral plan downgrades', () => {
    document.body.innerHTML = `
      <button>No thanks</button>
      <button>Not now</button>
      <button>Maybe later</button>
      <a href="#dismiss">Skip for now</a>
      <button>Cancel</button>
      <button>Close</button>
      <button>No thanks, I'd rather stay on the free plan</button>
    `;

    expect(confirmshamingRule.run(document)).toEqual([]);
  });

  it('does not flag editorial or navigational links outside prompt contexts', () => {
    document.body.innerHTML = `
      <nav>
        <a href="/deals">I don't want exclusive deals</a>
      </nav>
      <article>
        <a href="/blog/full-price">Why I prefer paying full price</a>
      </article>
      <main>
        <a href="/faq/savings">I hate saving money on subscriptions</a>
      </main>
    `;

    expect(confirmshamingRule.run(document)).toEqual([]);
  });

  it('does not flag non-interactive body text containing similar words', () => {
    document.body.innerHTML = `
      <p>No, I prefer paying full price is an example of confirmshaming.</p>
      <div id="info">I hate saving money on low-quality items.</div>
    `;

    expect(confirmshamingRule.run(document)).toEqual([]);
  });

  // Edge cases
  it('ignores hidden controls', () => {
    document.body.innerHTML = `
      <button hidden>No, I prefer paying full price</button>
      <button style="display: none;">I hate saving money</button>
      <a href="#" aria-hidden="true">I'll pass on my discount</a>
    `;

    expect(confirmshamingRule.run(document)).toEqual([]);
  });

  it('ignores controls with excessively long text blocks', () => {
    const longText = `No, I prefer paying full price ${'and extra details '.repeat(12)}`;
    document.body.innerHTML = `<button>${longText}</button>`;

    expect(confirmshamingRule.run(document)).toEqual([]);
  });

  it('ignores controls with empty or missing value attributes', () => {
    document.body.innerHTML = `
      <button>   </button>
      <input type="button" />
      <input type="submit" value="" />
    `;

    expect(confirmshamingRule.run(document)).toEqual([]);
  });
});
