import { beforeEach, describe, expect, it } from 'vitest';
import { urgencyPressureRule } from '../../src/engine/rules/urgency-pressure';

describe('urgencyPressureRule', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Positive cases (primary claim + supporting evidence)
  it('flags a deadline claim paired with a concrete countdown timer', () => {
    document.body.innerHTML = `
      <section id="promo">
        <p>Flash sale! Offer ends in 04:59</p>
        <button>Claim Now</button>
      </section>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('urgency-pressure');
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#promo');
    expect(findings[0]?.evidence.detail).toContain('deadline claim');
    expect(findings[0]?.evidence.detail).toContain('countdown timer');
    expect(findings[0]?.evidence.detail).toContain('urgent CTA');
  });

  it('flags a scarcity claim paired with live social-proof activity', () => {
    document.body.innerHTML = `
      <div id="hotel-card">
        <span>Only 2 left at this price! 14 people are viewing this right now.</span>
      </div>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('scarcity claim');
    expect(findings[0]?.evidence.detail).toContain('activity pressure');
  });

  it('flags a deadline claim supported by a visible role="timer" element', () => {
    document.body.innerHTML = `
      <aside id="banner">
        <span>Limited-time deal</span>
        <span role="timer">12m left</span>
      </aside>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('visible timer/countdown element');
  });

  it('flags combined deadline and scarcity claims as cross-claim evidence', () => {
    document.body.innerHTML = `
      <article id="deal-box">
        <p>Last chance — selling fast before restock.</p>
      </article>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('medium');
  });

  // Negative cases (must NOT fire without supporting evidence)
  it('does not flag a standalone limited-time claim without supporting evidence', () => {
    document.body.innerHTML = '<p id="plain">Limited time offer on winter coats.</p>';
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('does not flag a standalone stock count without supporting evidence', () => {
    document.body.innerHTML = '<div id="stock">Only 3 left in stock.</div>';
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('does not flag an ordinary seasonal sale announcement', () => {
    document.body.innerHTML = `
      <section id="seasonal">
        <p>Sale ends October 31. Free standard shipping on orders over $50.</p>
      </section>
    `;
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('does not flag legitimate session expiration, OTP, or operational notices', () => {
    document.body.innerHTML = `
      <div role="alert" id="session-warn">
        <p>Hurry, your session will expire in 5 minutes.</p>
        <button>Reserve now</button>
      </div>
      <div id="otp-box">
        <p>Your verification code expires in 02:00.</p>
      </div>
      <div id="flight-notice">
        <p>Hurry, boarding closes in 15 minutes.</p>
      </div>
    `;
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('does not flag wall-clock times of day or AM/PM schedules', () => {
    document.body.innerHTML = `
      <section id="brunch">
        <p>Limited-time brunch menu served 10:30 AM to 2:00 PM.</p>
      </section>
      <section id="support">
        <p>Flash sale support hours: 09:00 - 17:00.</p>
      </section>
    `;
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('does not flag standard e-commerce product cards with only a generic CTA', () => {
    document.body.innerHTML = `
      <article id="product-card">
        <p>Limited-time 10% off seasonal jackets.</p>
        <button>Shop Now</button>
      </article>
    `;
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('does not flag hyphenated adjectives like left-handed or form character counters', () => {
    document.body.innerHTML = `
      <div id="guitar">
        <p>Limited-time catalog: only 2 left-handed models.</p>
      </div>
      <div id="counter">
        <p>Hurry up: only 12 remaining characters allowed.</p>
      </div>
    `;
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('ignores matches inside nav, footer, or code blocks', () => {
    document.body.innerHTML = `
      <footer>
        <p>Flash sale! Offer ends in 04:59</p>
      </footer>
      <pre><code>Flash sale! Offer ends in 04:59</code></pre>
    `;
    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  // Edge cases
  it('deduplicates nested containers by reporting only the innermost match', () => {
    document.body.innerHTML = `
      <section id="outer">
        <div id="inner">
          <p>Flash sale! Ends in 09:59</p>
        </div>
      </section>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#inner > p');
  });

  it('ignores hidden containers and hidden timer elements', () => {
    document.body.innerHTML = `
      <div hidden>
        <p>Flash sale! Offer ends in 04:59</p>
      </div>
      <div id="hidden-timer">
        <span>Limited-time deal</span>
        <span role="timer" style="display: none;">04:59</span>
      </div>
    `;

    expect(urgencyPressureRule.run(document)).toEqual([]);
  });

  it('skips overly large containers to avoid matching entire page wrappers', () => {
    const padding = 'Regular product description text. '.repeat(25);
    document.body.innerHTML = `
      <div id="huge">
        <p>Flash sale! Offer ends in 04:59</p>
        <p>${padding}</p>
      </div>
    `;

    const findings = urgencyPressureRule.run(document);
    // The inner <p> itself is small and matches, while #huge is skipped.
    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#huge > p:nth-of-type(1)');
  });
});
