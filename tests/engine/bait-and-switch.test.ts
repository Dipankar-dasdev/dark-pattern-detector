import { beforeEach, describe, expect, it } from 'vitest';
import { baitAndSwitchRule } from '../../src/engine/rules/bait-and-switch';

describe('baitAndSwitchRule', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Positive cases
  it('flags an explicit Free/$0 CTA linking directly to a paid checkout or upgrade URL', () => {
    document.body.innerHTML = `
      <div id="promo">
        <a id="cta" href="/checkout?plan=annual-pro">Download Free</a>
      </div>
    `;

    const findings = baitAndSwitchRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('bait-and-switch');
    expect(findings[0]?.category).toBe('bait-and-switch');
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#cta');
    expect(findings[0]?.evidence.detail).toContain('/checkout?plan=annual-pro');
  });

  it('flags a "$0 today" CTA linking directly to /billing', () => {
    document.body.innerHTML = `
      <a id="zero-cta" href="https://example.com/billing/subscribe">Get $0 Today</a>
    `;

    const findings = baitAndSwitchRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
  });

  it('flags a misleading close/dismiss link pointing to a paid or promo destination', () => {
    document.body.innerHTML = `
      <dialog open>
        <p>Special Offer</p>
        <a id="fake-close" href="/billing/upgrade" aria-label="Close">×</a>
      </dialog>
    `;

    const findings = baitAndSwitchRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#fake-close');
    expect(findings[0]?.evidence.detail).toContain('/billing/upgrade');
  });

  it('flags an advertised price contradicted by an unavailable/higher-priced replacement in the same card', () => {
    document.body.innerHTML = `
      <article id="deal-card">
        <h3>Flash Deal: $19.99</h3>
        <p>Unavailable at this price — switch to our Pro Bundle for $99.00.</p>
      </article>
    `;

    const findings = baitAndSwitchRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#deal-card');
    expect(findings[0]?.evidence.detail).toContain('$19.99');
    expect(findings[0]?.evidence.detail).toContain('$99.00');
  });

  it('uses the discounted current price rather than an original price when comparing replacements', () => {
    document.body.innerHTML = `
      <article id="discounted-switch">
        <p>Was $99.00, now $19.99 — unavailable at this price, switch to our $49.00 bundle.</p>
      </article>
    `;

    const findings = baitAndSwitchRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.detail).toContain('$19.99');
    expect(findings[0]?.evidence.detail).toContain('$49.00');
  });

  it('flags a Free CTA linking to /plans or paid /cart?add=pro destinations', () => {
    document.body.innerHTML = `
      <a id="cart-bait" href="/cart?add=pro">Download Free</a>
      <a id="plans-bait" href="/plans?tier=pro">Get $0 Today</a>
    `;

    const findings = baitAndSwitchRule.run(document);

    expect(findings).toHaveLength(2);
    expect(findings[0]?.evidence.selector).toBe('#cart-bait');
    expect(findings[1]?.evidence.selector).toBe('#plans-bait');
  });

  // Negative cases
  it('does not flag legitimate free signup links', () => {
    document.body.innerHTML = `
      <a href="/signup?plan=free">Start Free Plan</a>
      <a href="/free-trial">Start Free Trial</a>
      <a href="/register">Free Account</a>
    `;

    expect(baitAndSwitchRule.run(document)).toEqual([]);
  });

  it('does not flag conditional free shipping or free returns', () => {
    document.body.innerHTML = `
      <a href="/checkout">Free shipping on orders over $50</a>
      <div id="shipping-note">
        <p>Free returns within 30 days. Standard shipping $5.99.</p>
      </div>
    `;

    expect(baitAndSwitchRule.run(document)).toEqual([]);
  });

  it('does not flag transparent payment requirements or neutral pricing links', () => {
    document.body.innerHTML = `
      <a href="/pricing">View Pricing</a>
      <div id="transparent">
        <p>14-day free trial, then $19.99/month. Cancel anytime.</p>
      </div>
    `;

    expect(baitAndSwitchRule.run(document)).toEqual([]);
  });

  it('does not flag ordinary close buttons or fragment close links', () => {
    document.body.innerHTML = `
      <dialog open>
        <button type="button" aria-label="Close">×</button>
        <a href="#close">Close</a>
        <a href="/help/faq">Close</a>
      </dialog>
    `;

    expect(baitAndSwitchRule.run(document)).toEqual([]);
  });

  it('does not flag an out-of-stock card when the alternative is not higher-priced', () => {
    document.body.innerHTML = `
      <article id="cheaper-alt">
        <p>Original model: $99.00. Out of stock — try this $49.00 alternative instead.</p>
      </article>
      <article id="savings-prefix">
        <p>Save $10.00! Item ($199.00) out of stock — try this $49.00 alternative instead.</p>
      </article>
    `;

    expect(baitAndSwitchRule.run(document)).toEqual([]);
  });

  // Edge cases
  it('ignores hidden elements and matches inside nav, footer, or code blocks', () => {
    document.body.innerHTML = `
      <a hidden href="/checkout">Download Free</a>
      <a style="display: none;" href="/upgrade" aria-label="Close">×</a>
      <footer>
        <a href="/checkout">Start Free</a>
      </footer>
      <pre><code>&lt;a href="/checkout"&gt;Download Free&lt;/a&gt;</code></pre>
    `;

    expect(baitAndSwitchRule.run(document)).toEqual([]);
  });

  it('deduplicates nested matching containers for card price switches', () => {
    document.body.innerHTML = `
      <section id="outer">
        <div id="inner">
          <p>Advertised at $15.00 — no longer available, switch to alternative bundle at $75.00.</p>
        </div>
      </section>
    `;

    const findings = baitAndSwitchRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#inner');
  });
});
