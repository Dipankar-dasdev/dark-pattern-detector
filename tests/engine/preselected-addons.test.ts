import { beforeEach, describe, expect, it } from 'vitest';
import { preselectedAddonsRule } from '../../src/engine/rules/preselected-addons';

describe('preselectedAddonsRule', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // Positive cases
  it('flags a pre-checked shipping protection checkbox with explicit price', () => {
    document.body.innerHTML = `
      <form id="checkout">
        <div class="addon-row">
          <input id="ship-protect" type="checkbox" checked />
          <label for="ship-protect">Add Shipping Protection (+$4.99)</label>
        </div>
      </form>
    `;

    const findings = preselectedAddonsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe('preselected-addons');
    expect(findings[0]?.category).toBe('sneaking');
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#ship-protect');
    expect(findings[0]?.evidence.detail).toContain('Shipping Protection');
    expect(findings[0]?.evidence.detail).toContain('$4.99');
  });

  it('flags a pre-checked extended warranty inside a wrapping label with sibling price span', () => {
    document.body.innerHTML = `
      <div id="warranty-row">
        <label>
          <input id="warranty" type="checkbox" checked />
          2-Year Extended Warranty
        </label>
        <span class="price">$29.00</span>
      </div>
    `;

    const findings = preselectedAddonsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#warranty');
  });

  it('flags a pre-checked optional paid gift wrapping or priority processing extra as medium severity', () => {
    document.body.innerHTML = `
      <div id="extras">
        <label>
          <input id="gift-wrap" type="checkbox" checked />
          Add Gift Wrapping ($5.00)
        </label>
      </div>
    `;

    const findings = preselectedAddonsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('medium');
    expect(findings[0]?.confidence).toBe('high');
  });

  it('flags an aria role="checkbox" with aria-checked="true" for travel insurance', () => {
    document.body.innerHTML = `
      <div id="trip-extra">
        <span id="trip-label">Include Travel Insurance (+$18.50)</span>
        <div
          id="ins-toggle"
          role="checkbox"
          aria-checked="true"
          aria-labelledby="trip-label"
        ></div>
      </div>
    `;

    const findings = preselectedAddonsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe('high');
    expect(findings[0]?.confidence).toBe('high');
    expect(findings[0]?.evidence.selector).toBe('#ins-toggle');
  });

  // Negative cases
  it('does not flag unchecked paid add-ons', () => {
    document.body.innerHTML = `
      <label>
        <input id="travel-ins" type="checkbox" />
        Add Travel Protection (+$18.00)
      </label>
    `;

    expect(preselectedAddonsRule.run(document)).toEqual([]);
  });

  it('does not flag required or disabled checkboxes', () => {
    document.body.innerHTML = `
      <label>
        <input id="req-ins" type="checkbox" checked required />
        Mandatory Travel Insurance ($20.00)
      </label>
      <label>
        <input id="aria-req" type="checkbox" checked aria-required="true" />
        Mandatory Protection Plan ($10.00)
      </label>
      <label>
        <input id="locked" type="checkbox" checked disabled />
        Included Warranty ($15.00)
      </label>
    `;

    expect(preselectedAddonsRule.run(document)).toEqual([]);
  });

  it('does not flag ordinary checked preferences, legal agreements, or price filters', () => {
    document.body.innerHTML = `
      <form>
        <label><input type="checkbox" checked /> Remember me</label>
        <label><input type="checkbox" checked /> Same as shipping address</label>
        <label><input type="checkbox" checked /> I agree to the Terms and Conditions</label>
        <label><input type="checkbox" checked /> Price filter: $25 - $50</label>
        <label><input type="checkbox" checked /> Subscribe to email updates</label>
      </form>
    `;

    expect(preselectedAddonsRule.run(document)).toEqual([]);
  });

  it('does not flag explicitly free optional extras or no-charge wording', () => {
    document.body.innerHTML = `
      <label>
        <input type="checkbox" checked />
        Free gift wrapping — no additional cost
      </label>
      <label>
        <input type="checkbox" checked />
        Complimentary add-on — no charge
      </label>
      <div class="card">
        <label>
          <input id="pa-free" type="checkbox" checked />
          Free gift wrapping
        </label>
        <p class="note">Explicitly free add-on with no additional cost.</p>
      </div>
      <label>
        <input type="checkbox" checked />
        Free priority shipping
      </label>
    `;

    expect(preselectedAddonsRule.run(document)).toEqual([]);
  });

  it('still detects a genuinely paid preselected add-on alongside free-item regression cases', () => {
    document.body.innerHTML = `
      <form>
        <label><input type="checkbox" checked /> Free gift wrapping — no additional cost</label>
        <label><input id="paid-addon" type="checkbox" checked /> Add Purchase Protection (+$7.50)</label>
      </form>
    `;

    const findings = preselectedAddonsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#paid-addon');
  });

  // Edge cases
  it('ignores hidden checkboxes and checkboxes inside footer or code blocks', () => {
    document.body.innerHTML = `
      <div hidden>
        <label><input type="checkbox" checked /> Travel Insurance ($15.00)</label>
      </div>
      <div style="display: none;">
        <label><input type="checkbox" checked /> Shipping Protection ($4.99)</label>
      </div>
      <footer>
        <label><input type="checkbox" checked /> Extended Warranty ($29.00)</label>
      </footer>
      <pre><code><input type="checkbox" checked /> Travel Insurance ($15.00)</code></pre>
    `;

    expect(preselectedAddonsRule.run(document)).toEqual([]);
  });

  it('does not bleed sibling checkbox context when multiple checkboxes share a form', () => {
    document.body.innerHTML = `
      <form id="multi">
        <div class="row">
          <input id="prefs" type="checkbox" checked />
          <label for="prefs">Save my address</label>
        </div>
        <div class="row">
          <input id="ins" type="checkbox" />
          <label for="ins">Add Travel Insurance (+$19.00)</label>
        </div>
      </form>
    `;

    expect(preselectedAddonsRule.run(document)).toEqual([]);
  });

  it('produces a single finding per checked add-on even inside nested containers', () => {
    document.body.innerHTML = `
      <section id="outer">
        <div id="inner">
          <label>
            <input id="upsell" type="checkbox" checked />
            Premium Upgrade (+$12.00/mo)
          </label>
        </div>
      </section>
    `;

    const findings = preselectedAddonsRule.run(document);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.evidence.selector).toBe('#upsell');
  });
});
