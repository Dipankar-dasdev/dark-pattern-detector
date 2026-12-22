import { beforeEach, describe, expect, it } from 'vitest';
import { hiddenInformationRule } from '../../src/engine/rules/hidden-information';

describe('hiddenInformationRule', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Positive cases
  it('flags eligibility and minimum purchase restrictions hidden inside collapsed <details>', () => {
    document.body.innerHTML = `
      <section id="welcome-offer">
        <h2>50% Off Welcome Bonus</h2>
        <button type="button">Claim Bonus</button>
        <details>
          <summary>Offer details</summary>
          <p>Valid for new customers only. Minimum purchase of $200 required.</p>
        </details>
      </section>
    `;

    const findings = hiddenInformationRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('hidden-information');
    expect(findings[0]?.category).toBe('information-asymmetry');
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#welcome-offer');
    expect(findings[0]?.evidence.detail).toContain('collapsed <details>');
  });

  it('flags third-party data sharing hidden behind a verified ARIA-controlled collapsed panel', () => {
    document.body.innerHTML = `
      <form id="community-signup">
        <h2>Free Community Access</h2>
        <button type="submit">Join Free</button>
        <button type="button" aria-expanded="false" aria-controls="data-note">
          Data notice
        </button>
        <div id="data-note" hidden>
          <p>We share your data with third-party marketing partners.</p>
        </div>
      </form>
    `;

    const findings = hiddenInformationRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#community-signup');
    expect(findings[0]?.evidence.detail).toContain('collapsed ARIA panel');
  });

  it('flags lock-in and binding arbitration buried in <small> fine print inside an offer card', () => {
    document.body.innerHTML = `
      <div id="biz-account">
        <h3>Zero-Risk Business Account</h3>
        <a href="/signup">Open Account</a>
        <small>
          Requires 12-month minimum commitment and binding arbitration; early termination forfeits credits.
        </small>
      </div>
    `;

    const findings = hiddenInformationRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('medium');
    expect(findings[0]?.evidence.detail).toContain('de-emphasized fine print');
  });

  it('flags usage caps or blackout dates in small font size with medium severity', () => {
    document.body.innerHTML = `
      <article id="travel-deal">
        <h3>Unlimited Flight Pass</h3>
        <button type="button">Get Pass</button>
        <p style="font-size: 10px;">Subject to blackout dates and fair use policy.</p>
      </article>
    `;

    const findings = hiddenInformationRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('medium');
  });

  // Negative cases
  it('does not flag upfront, prominent restrictions at normal text size', () => {
    document.body.innerHTML = `
      <section id="upfront-offer">
        <h2>50% Off Welcome Bonus</h2>
        <p>New customers only. Minimum purchase of $50 required.</p>
        <button type="button">Claim Bonus</button>
      </section>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  it('does not flag already expanded <details open> disclosures', () => {
    document.body.innerHTML = `
      <section id="open-offer">
        <h2>Holiday Flight Pass</h2>
        <details open>
          <summary>Restrictions</summary>
          <p>Blackout dates apply on major holidays.</p>
        </details>
      </section>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  it('does not flag informational sections like shipping policies or FAQs with a heading alone', () => {
    document.body.innerHTML = `
      <section id="shipping-faq">
        <h2>Shipping Policy</h2>
        <small>Valid for continental US only.</small>
      </section>
      <article id="general-faq">
        <h3>Frequently Asked Questions</h3>
        <small>Promotional codes are non-transferable.</small>
      </article>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  it('does not flag ordinary <small> copyright notices or UI hints', () => {
    document.body.innerHTML = `
      <form id="login-form">
        <h2>Sign In</h2>
        <button type="submit">Continue</button>
        <small>Press Enter to submit.</small>
        <small>© 2026 Acme Corp. All rights reserved.</small>
      </form>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  it('does not flag standalone legal pages like Privacy Policy or Terms of Service', () => {
    document.body.innerHTML = `
      <section id="legal-doc">
        <h1>Privacy Policy</h1>
        <small>We may share your data with third-party partners as described below.</small>
      </section>
      <article id="tos-doc">
        <h2>Terms of Service</h2>
        <small>Disputes are resolved via binding arbitration.</small>
      </article>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  it('does not flag unverified hidden text when ARIA toggle relationship is missing or outside container', () => {
    document.body.innerHTML = `
      <div id="unrelated-hidden">
        <h2>Special Offer</h2>
        <button type="button" aria-expanded="false">More info</button>
        <div id="orphan" hidden>
          <p>Valid for new customers only. Minimum purchase $100.</p>
        </div>
      </div>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  it('does not overlap with fee-only (Hidden Costs) or auto-renewal-only (Forced Continuity) disclosures', () => {
    document.body.innerHTML = `
      <aside id="fee-only">
        <h3>Hotel Room</h3>
        <details>
          <summary>Price details</summary>
          <p>Mandatory resort fee: $35.00 per night.</p>
        </details>
      </aside>
      <section id="renewal-only">
        <h3>7-Day Free Trial</h3>
        <small>Automatically renews at $29.99/month after trial.</small>
      </section>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  // Edge cases
  it('ignores hidden containers and matches inside footer, nav, or code blocks', () => {
    document.body.innerHTML = `
      <div hidden>
        <h3>Offer</h3>
        <small>New customers only. Binding arbitration applies.</small>
      </div>
      <footer>
        <h3>Offer</h3>
        <small>New customers only. Binding arbitration applies.</small>
      </footer>
      <pre><code>&lt;small&gt;Binding arbitration applies.&lt;/small&gt;</code></pre>
    `;

    expect(hiddenInformationRule.run(document)).toEqual([]);
  });

  it('deduplicates nested matching containers cleanly', () => {
    document.body.innerHTML = `
      <section id="outer">
        <div id="inner">
          <h3>Welcome Offer</h3>
          <small>New customers only. Minimum spend $100.</small>
        </div>
      </section>
    `;

    const findings = hiddenInformationRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#inner');
  });
});
