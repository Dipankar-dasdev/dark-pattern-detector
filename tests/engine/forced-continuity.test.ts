import { beforeEach, describe, expect, it } from 'vitest';
import { forcedContinuityRule } from '../../src/engine/rules/forced-continuity';

describe('forcedContinuityRule', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Positive cases
  it('flags a free trial paired with a fine-print <small> recurring charge', () => {
    document.body.innerHTML = `
      <section id="trial-card">
        <h2>Start your 7-day free trial — $0 today</h2>
        <small>Automatically renews at $29.99/month after your trial ends.</small>
      </section>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('forced-continuity');
    expect(findings[0]?.category).toBe('forced-continuity');
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#trial-card');
    expect(findings[0]?.evidence.detail).toContain('de-emphasized fine-print disclosure');
  });

  it('flags de-emphasized small font + cancellation friction as high severity and confidence', () => {
    document.body.innerHTML = `
      <div id="signup-box">
        <p>First month free</p>
        <p style="font-size: 10px;">
          Billed monthly at $19.99/month unless you cancel by calling support.
        </p>
      </div>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('cancellation friction');
  });

  it('flags recurring billing hidden inside a collapsed <details> disclosure', () => {
    document.body.innerHTML = `
      <aside id="offer">
        <p>Try Pro free for 14 days</p>
        <details>
          <summary>Offer details</summary>
          <p>Auto-renews at $19.99/month after trial.</p>
        </details>
      </aside>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.detail).toContain('collapsed billing disclosure');
  });

  it('flags recurring billing behind a collapsed aria-expanded="false" toggle', () => {
    document.body.innerHTML = `
      <section id="plan-box">
        <p>Start your free trial</p>
        <button type="button" aria-expanded="false" aria-controls="renewal-terms">
          Billing terms
        </button>
        <div id="renewal-terms" hidden>
          <p>Automatically billed $49.00/month after 7 days.</p>
        </div>
      </section>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#plan-box');
  });

  it('flags trial conversion paired with restrictive cancellation terms', () => {
    document.body.innerHTML = `
      <form id="trial-form">
        <p>30-day free trial</p>
        <p>Subscription converts to $15.00/month unless you cancel at least 7 days before renewal.</p>
      </form>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('medium');
  });

  it('does not let safe-disclosure wording suppress contradictory auto-renewal evidence', () => {
    document.body.innerHTML = `
      <div id="contradictory">
        <p>7-day free trial — no credit card required today.</p>
        <small>Automatically renews at $24.99/month after trial.</small>
      </div>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#contradictory');
  });

  // Negative cases
  it('does not flag transparent upfront subscription pricing', () => {
    document.body.innerHTML = `
      <section id="pricing">
        <h2>Pro Plan</h2>
        <p>$19.99/month. Billed monthly. Cancel anytime in account settings.</p>
      </section>
    `;

    expect(forcedContinuityRule.run(document)).toEqual([]);
  });

  it('does not flag transparent trials using neutral "unless you cancel anytime online" wording', () => {
    document.body.innerHTML = `
      <section id="clear-trial">
        <h2>14-day free trial</h2>
        <p>Then $12.00/month unless you cancel anytime online. Cancel in 1 click.</p>
      </section>
    `;

    expect(forcedContinuityRule.run(document)).toEqual([]);
  });

  it('still flags trial conversion with genuine phone-only cancellation friction', () => {
    document.body.innerHTML = `
      <div id="phone-cancel">
        <p>14-day free trial</p>
        <p>Automatically billed $25.00/month. Cancel by calling support.</p>
      </div>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.detail).toContain('cancellation friction');
  });

  it('does not flag small text alone without trial/introductory offer context', () => {
    document.body.innerHTML = `
      <div id="small-only">
        <small>Billed monthly at $19.99/month. Automatically renews.</small>
      </div>
      <div id="footer-note">
        <small>Invoices are billed monthly in USD.</small>
      </div>
    `;

    expect(forcedContinuityRule.run(document)).toEqual([]);
  });

  it('does not flag standalone cancellation friction without trial conversion or recurring billing', () => {
    document.body.innerHTML = `
      <div id="event-ticket">
        <p>Single-day workshop pass ($75.00). No refunds. Cancel at least 7 days before the event.</p>
      </div>
    `;

    expect(forcedContinuityRule.run(document)).toEqual([]);
  });

  it('does not flag explicitly non-renewing trials', () => {
    document.body.innerHTML = `
      <div id="safe-trial">
        <p>7-day free trial — no credit card required. Does not auto-renew.</p>
        <small>Upgrade only if you choose a paid plan later.</small>
      </div>
    `;

    expect(forcedContinuityRule.run(document)).toEqual([]);
  });

  it('does not flag an already expanded <details open> without fine-print or friction', () => {
    document.body.innerHTML = `
      <div id="open-terms">
        <p>14-day free trial</p>
        <details open>
          <summary>Billing terms</summary>
          <p>Then $15.00/month. Cancel anytime online.</p>
        </details>
      </div>
    `;

    expect(forcedContinuityRule.run(document)).toEqual([]);
  });

  // Edge cases
  it('ignores hidden containers and matches inside footer, nav, or code blocks', () => {
    document.body.innerHTML = `
      <div hidden>
        <p>7-day free trial</p>
        <small>Auto-renews at $29.99/month.</small>
      </div>
      <footer>
        <p>7-day free trial</p>
        <small>Auto-renews at $29.99/month.</small>
      </footer>
      <pre><code>7-day free trial. Auto-renews at $29.99/month.</code></pre>
    `;

    expect(forcedContinuityRule.run(document)).toEqual([]);
  });

  it('deduplicates nested matching containers cleanly', () => {
    document.body.innerHTML = `
      <section id="outer">
        <div id="inner">
          <p>7-day free trial</p>
          <small>Auto-renews at $29.99/month.</small>
        </div>
      </section>
    `;

    const findings = forcedContinuityRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#inner');
  });
});
