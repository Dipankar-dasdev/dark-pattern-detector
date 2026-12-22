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

  it('flags compact countdown formats like "2h 15m left", "04m 30s", and "1 hour 20 minutes remaining"', () => {
    document.body.innerHTML = `
      <section id="compact-1">
        <p>Flash sale! 2h 15m left</p>
      </section>
      <section id="compact-2">
        <p>Limited-time offer: 04m 30s</p>
      </section>
      <section id="compact-3">
        <p>Only 3 left — 1 hour 20 minutes remaining</p>
      </section>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(3);
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('2h 15m left');
    expect(findings[1]?.confidence).toBe('high');
    expect(findings[1]?.evidence.detail).toContain('04m 30s');
    expect(findings[2]?.confidence).toBe('high');
    expect(findings[2]?.evidence.detail).toContain('1 hour 20 minutes remaining');
  });

  it('detects a genuine countdown even when preceded or followed by a delivery estimate', () => {
    document.body.innerHTML = `
      <section id="delivery-then-sale">
        <p>Express delivery in 2h 15m. Flash sale: 04m 30s left!</p>
      </section>
      <section id="sale-then-delivery">
        <p>Flash sale: 04m 30s left! Express delivery in 2h 15m.</p>
      </section>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(2);
    expect(findings[0]?.evidence.selector).toBe('#delivery-then-sale > p');
    expect(findings[0]?.evidence.detail).toContain('04m 30s left');
    expect(findings[1]?.evidence.selector).toBe('#sale-then-delivery > p');
    expect(findings[1]?.evidence.detail).toContain('04m 30s left');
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

  it('does not flag standalone compact durations, delivery estimates, or elapsed-time labels', () => {
    document.body.innerHTML = `
      <p id="standalone-compact">2h 15m left</p>
      <p id="standalone-ms">04m 30s</p>
      <section id="delivery-est">
        <p>Limited-time offer: Express delivery in 2h 15m.</p>
      </section>
      <section id="elapsed-label">
        <p>Flash sale recap: 04m 30s elapsed</p>
      </section>
      <section id="video-runtime">
        <p>Limited-time preview — runtime: 1 hour 20 minutes</p>
      </section>
      <section id="multiple-ordinary">
        <p>Limited-time offer: Ships in 2h 15m. Video duration: 04m 30s.</p>
      </section>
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

  it('deduplicates nested containers sharing identical evidence into one finding', () => {
    document.body.innerHTML = `
      <div id="card">
        <div>
          <div>
            <div>Limited time deal Ends in 06:49</div>
          </div>
        </div>
      </div>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.snippet).toBe('Limited time deal Ends in 06:49');
  });

  it('deduplicates separate cloned or non-nested DOM nodes with identical evidence', () => {
    document.body.innerHTML = `
      <div class="carousel">
        <div class="slide"><div><div>Limited time deal Ends in 06:49</div></div></div>
        <div class="slide"><div><div>Limited time deal Ends in 06:49</div></div></div>
        <div class="slide"><div><div>Limited time deal Ends in 06:49</div></div></div>
      </div>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe('urgency-pressure-1');
    expect(findings[0]?.evidence.snippet).toBe('Limited time deal Ends in 06:49');
  });

  it('preserves separate findings for distinct products that share the same countdown', () => {
    document.body.innerHTML = `
      <div class="grid">
        <article id="product-a">
          <p>Wireless Mouse — Limited time deal Ends in 06:49</p>
        </article>
        <article id="product-b">
          <p>Mechanical Keyboard — Limited time deal Ends in 06:49</p>
        </article>
      </div>
    `;

    const findings = urgencyPressureRule.run(document);

    expect(findings).toHaveLength(2);
    expect(findings[0]?.evidence.selector).toBe('#product-a > p');
    expect(findings[1]?.evidence.selector).toBe('#product-b > p');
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
