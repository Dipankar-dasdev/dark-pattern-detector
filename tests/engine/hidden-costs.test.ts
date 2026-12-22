import { beforeEach, describe, expect, it } from 'vitest';
import { hiddenCostsRule } from '../../src/engine/rules/hidden-costs';

describe('hiddenCostsRule', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Positive cases
  it('flags a mandatory fee revealed in a late checkout or payment step', () => {
    document.body.innerHTML = `
      <section id="payment-summary" data-step="payment">
        <h2>Payment &amp; Order Review</h2>
        <p>Ticket: $80.00</p>
        <p>Service fee: $14.50</p>
        <p>Total: $94.50</p>
      </section>
    `;

    const findings = hiddenCostsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('hidden-costs');
    expect(findings[0]?.category).toBe('drip-pricing');
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('medium');
    expect(findings[0]?.evidence.selector).toBe('#payment-summary');
    expect(findings[0]?.evidence.detail).toContain('mandatory fee');
    expect(findings[0]?.evidence.detail).toContain('late checkout/booking context');
  });

  it('flags explicit late-disclosure wording with high severity and confidence', () => {
    document.body.innerHTML = `
      <div id="offer-box">
        <p>Concert passes from $49.00. Mandatory booking fee added at checkout.</p>
      </div>
    `;

    const findings = hiddenCostsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('late-disclosure wording');
  });

  it('flags mandatory fees tucked inside a collapsed <details> disclosure', () => {
    document.body.innerHTML = `
      <aside id="stay-card">
        <p>$129 per night</p>
        <details>
          <summary>Price details</summary>
          <p>Mandatory resort fee: $35.00 per night</p>
        </details>
      </aside>
    `;

    const findings = hiddenCostsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('collapsed fee breakdown');
  });

  it('flags mandatory fees behind a collapsed aria-expanded="false" toggle', () => {
    document.body.innerHTML = `
      <section id="booking-box">
        <p>Room total: $210.00</p>
        <button type="button" aria-expanded="false" aria-controls="fee-panel">
          View fee breakdown
        </button>
        <div id="fee-panel" hidden>
          <p>Cleaning fee: $45.00</p>
        </div>
      </section>
    `;

    const findings = hiddenCostsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#booking-box');
  });

  it('flags mandatory fees behind a collapsed aria-expanded="false" "Price details" toggle', () => {
    document.body.innerHTML = `
      <section id="booking-details">
        <p>Room total: $210.00</p>
        <button type="button" aria-expanded="false" aria-controls="details-panel">
          Price details
        </button>
        <div id="details-panel" hidden>
          <p>Cleaning fee: $45.00</p>
        </div>
      </section>
    `;

    const findings = hiddenCostsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#booking-details');
  });

  // Negative cases (ordinary upfront pricing must NOT be flagged)
  it('does not flag an upfront product card merely mentioning "at checkout" in body prose', () => {
    document.body.innerHTML = `
      <article id="upfront-hotel">
        <h3>Hotel Room</h3>
        <p>Resort fee: $25.00. Pay at checkout.</p>
      </article>
    `;

    expect(hiddenCostsRule.run(document)).toEqual([]);
  });

  it('does not flag an ordinary checkout summary with only subtotal, shipping, and tax', () => {
    document.body.innerHTML = `
      <section id="checkout-summary" data-step="payment">
        <h2>Checkout</h2>
        <p>Subtotal: $50.00</p>
        <p>Shipping: $5.99</p>
        <p>Estimated tax: $4.50</p>
        <p>Total: $60.49</p>
      </section>
    `;

    expect(hiddenCostsRule.run(document)).toEqual([]);
  });

  it('does not flag upfront transparent breakdowns that disclose fees immediately', () => {
    document.body.innerHTML = `
      <article id="listing-price">
        <p>Nightly rate: $120.00</p>
        <p>Resort fee: $25.00</p>
        <p>Taxes: $15.00</p>
        <p>Total: $160.00</p>
      </article>
    `;

    expect(hiddenCostsRule.run(document)).toEqual([]);
  });

  it('does not flag an already expanded <details open> breakdown without late-reveal cues', () => {
    document.body.innerHTML = `
      <div id="open-breakdown">
        <details open>
          <summary>Price breakdown</summary>
          <p>Cleaning fee: $30.00</p>
        </details>
      </div>
    `;

    expect(hiddenCostsRule.run(document)).toEqual([]);
  });

  it('does not flag explicit all-inclusive / no-hidden-fees assurances', () => {
    document.body.innerHTML = `
      <div id="all-in">
        <p>Total $199.00 — includes all taxes and fees. No hidden fees at checkout.</p>
      </div>
    `;

    expect(hiddenCostsRule.run(document)).toEqual([]);
  });

  // Edge cases
  it('ignores hidden containers', () => {
    document.body.innerHTML = `
      <div hidden>
        <p>Service fee added at checkout: $15.00</p>
      </div>
      <div style="display: none;">
        <p>Mandatory booking fee added at checkout</p>
      </div>
    `;

    expect(hiddenCostsRule.run(document)).toEqual([]);
  });

  it('ignores matches inside footer or code blocks', () => {
    document.body.innerHTML = `
      <footer>
        <p>Service fee added at checkout.</p>
      </footer>
      <pre><code>Mandatory booking fee added at checkout.</code></pre>
    `;

    expect(hiddenCostsRule.run(document)).toEqual([]);
  });

  it('deduplicates nested matching containers cleanly', () => {
    document.body.innerHTML = `
      <section id="outer">
        <div id="inner">
          <p>Mandatory service fee added at checkout.</p>
        </div>
      </section>
    `;

    const findings = hiddenCostsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#inner');
  });
});
