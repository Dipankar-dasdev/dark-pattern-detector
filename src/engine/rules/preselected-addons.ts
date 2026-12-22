import { getElementSelector, getVisibleText, isElementVisible, normalizeText } from '../../shared/dom-utils';
import type { Confidence, DetectionRule, Finding, Severity } from '../../shared/types';

const CHECKBOX_SELECTOR = 'input[type="checkbox"], [role="checkbox"]';
const NON_MARKETING_ANCESTORS = 'nav, footer, code, pre';
const MAX_LABEL_LENGTH = 260;
const MAX_SNIPPET_LENGTH = 160;

const CURRENCY_GLOBAL_PATTERN =
  /(?:[+-]\s*)?(?:[$€£¥]|USD|EUR|GBP)\s*\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{2})?\s*(?:USD|EUR|GBP)/gi;

const DISCOUNT_PREFIX_PATTERN =
  /\b(?:save|saving|savings\s+of|discount(?:\s+of)?|take|get|up\s+to)\s*$/i;
const DISCOUNT_SUFFIX_PATTERN = /^\s*(?:off|discount|savings?)\b/i;

function findPaidCurrency(text: string): string | null {
  for (const match of text.matchAll(CURRENCY_GLOBAL_PATTERN)) {
    const raw = match[0];
    if (!raw || match.index === undefined) {
      continue;
    }

    if (raw.trimStart().startsWith('-')) {
      continue;
    }

    const prefix = text.slice(Math.max(0, match.index - 20), match.index);
    const suffix = text.slice(match.index + raw.length, match.index + raw.length + 16);

    if (DISCOUNT_PREFIX_PATTERN.test(prefix) || DISCOUNT_SUFFIX_PATTERN.test(suffix)) {
      continue;
    }

    const numeric = Number.parseFloat(raw.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(numeric) && numeric > 0) {
      return raw;
    }
  }

  return null;
}

const COST_PHRASE_PATTERN =
  /(?<!\b(?:no|without|zero)\s+)\b(extra\s+cost|additional\s+(?:cost|charge|fee)|add\s+for\s+|upgrade\s+for\s+|per\s+(?:month|year|night|day|ticket|item)|\/\s*(?:mo|yr|night))\b/i;

const HIGH_IMPACT_ADDON_PATTERN =
  /\b(insurance|travel\s+protection|trip\s+protection|shipping\s+protection|package\s+protection|purchase\s+protection|protection\s+plan|extended\s+warranty|warranty|care\s+plan|premium\s+upgrade)\b/i;

const GENERAL_ADDON_PATTERN =
  /\b(priority\s+(?:shipping|processing|handling|boarding|support)|express\s+(?:shipping|processing)|seat\s+selection|baggage|carbon\s+offset|donation|gift\s+wrap(?:ping)?|vip\s+(?:access|upgrade|support)|add-?on|coverage)\b/i;

const NON_ADDON_EXCLUSION_PATTERN =
  /\b(remember\s+me|keep\s+me\s+signed\s+in|stay\s+signed\s+in|terms\s+(?:and|&|of)|privacy\s+policy|cookie\s+policy|i\s+agree|i\s+accept|same\s+as\s+(?:billing|shipping)|save\s+(?:my\s+)?(?:card|payment|address|info)|newsletter|email\s+updates|marketing\s+emails?|sms\s+alerts?|dark\s+mode)\b/i;

const FREE_EXCLUSION_PATTERN =
  /\b(free|complimentary|no\s+(?:additional|extra)\s+(?:cost|charge|fee)|no\s+charge|at\s+no\s+(?:cost|charge)|free\s+of\s+charge)\b/i;

function truncateSnippet(text: string): string {
  if (text.length <= MAX_SNIPPET_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_SNIPPET_LENGTH - 3)}...`;
}

function isCheckedOptionalCheckbox(control: Element): boolean {
  if (control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true') {
    return false;
  }

  if (control.hasAttribute('required') || control.getAttribute('aria-required') === 'true') {
    return false;
  }

  if (control.tagName.toUpperCase() === 'INPUT') {
    return (control as HTMLInputElement).checked;
  }

  return control.getAttribute('aria-checked')?.toLowerCase() === 'true';
}

function getExplicitLabelText(control: Element): string {
  const doc = control.ownerDocument;
  const parts: string[] = [];

  const ariaLabel = normalizeText(control.getAttribute('aria-label') ?? '');
  if (ariaLabel.length > 0) {
    parts.push(ariaLabel);
  }

  const labelledBy = normalizeText(control.getAttribute('aria-labelledby') ?? '');
  if (labelledBy.length > 0) {
    for (const id of labelledBy.split(' ')) {
      const target = doc.getElementById(id);
      if (target && isElementVisible(target)) {
        const text = getVisibleText(target);
        if (text.length > 0) {
          parts.push(text);
        }
      }
    }
  }

  const wrappingLabel = control.closest('label');
  if (wrappingLabel && isElementVisible(wrappingLabel)) {
    const text = getVisibleText(wrappingLabel);
    if (text.length > 0) {
      parts.push(text);
    }
  }

  const id = control.getAttribute('id')?.trim() ?? '';
  if (id.length > 0) {
    const labels = Array.from(doc.querySelectorAll('label[for]'));
    for (const label of labels) {
      if (label.getAttribute('for') === id && isElementVisible(label)) {
        const text = getVisibleText(label);
        if (text.length > 0) {
          parts.push(text);
        }
      }
    }
  }

  return normalizeText(parts.join(' '));
}

const CONTEXT_STOP_TAGS = new Set([
  'TABLE',
  'TBODY',
  'THEAD',
  'TFOOT',
  'FORM',
  'MAIN',
  'BODY',
  'HTML',
]);

function getLocalOptionContext(control: Element): string {
  let best = getExplicitLabelText(control);
  let scope: Element | null = control.parentElement;

  for (let depth = 0; depth < 3 && scope !== null; depth += 1) {
    const tag = scope.tagName.toUpperCase();
    if (CONTEXT_STOP_TAGS.has(tag)) {
      break;
    }

    // Only inspect a parent container if this checkbox is the sole checkbox inside it
    // so sibling options cannot bleed into this control's context.
    const checkboxesInScope = scope.querySelectorAll(CHECKBOX_SELECTOR);
    if (checkboxesInScope.length !== 1) {
      break;
    }

    if (isElementVisible(scope)) {
      const scopeText = getVisibleText(scope);
      if (scopeText.length > best.length && scopeText.length <= MAX_LABEL_LENGTH) {
        best = scopeText;
      }
    }

    scope = scope.parentElement;
  }

  return best;
}

export const preselectedAddonsRule: DetectionRule = {
  id: 'preselected-addons',
  category: 'sneaking',
  title: 'Preselected optional paid add-on',

  run(doc: Document): readonly Finding[] {
    const findings: Finding[] = [];
    const controls = Array.from(doc.querySelectorAll(CHECKBOX_SELECTOR));

    for (const control of controls) {
      if (control.closest(NON_MARKETING_ANCESTORS) !== null) {
        continue;
      }

      if (!isElementVisible(control) || !isCheckedOptionalCheckbox(control)) {
        continue;
      }

      const contextText = getLocalOptionContext(control);
      if (contextText.length === 0 || contextText.length > MAX_LABEL_LENGTH) {
        continue;
      }

      if (NON_ADDON_EXCLUSION_PATTERN.test(contextText)) {
        continue;
      }

      const highImpactMatch = contextText.match(HIGH_IMPACT_ADDON_PATTERN);
      const generalAddonMatch = contextText.match(GENERAL_ADDON_PATTERN);
      const addonMatch = highImpactMatch ?? generalAddonMatch;

      if (!addonMatch?.[0]) {
        continue;
      }

      const paidCurrency = findPaidCurrency(contextText);
      const hasPaidCurrency = paidCurrency !== null;
      const costPhraseMatch = contextText.match(COST_PHRASE_PATTERN);
      const hasCostEvidence = hasPaidCurrency || costPhraseMatch !== null;

      // Explicit free / no-charge wording overrides generic cost phrases unless a non-zero price is present.
      if (FREE_EXCLUSION_PATTERN.test(contextText) && !hasPaidCurrency) {
        continue;
      }

      // General add-on terms (like "extra", "donation", "gift wrap") require explicit cost evidence.
      if (!highImpactMatch && !hasCostEvidence) {
        continue;
      }

      const severity: Severity = highImpactMatch ? 'high' : 'medium';
      const confidence: Confidence = hasCostEvidence ? 'high' : 'medium';

      const cues = [
        'preselected optional checkbox',
        `add-on ("${addonMatch[0]}")`,
      ];
      if (paidCurrency) {
        cues.push(`extra cost ("${paidCurrency}")`);
      } else if (costPhraseMatch?.[0]) {
        cues.push(`cost cue ("${costPhraseMatch[0]}")`);
      }

      findings.push({
        id: `preselected-addons-${findings.length + 1}`,
        ruleId: 'preselected-addons',
        category: 'sneaking',
        title: 'Preselected optional paid add-on',
        severity,
        confidence,
        explanation:
          'An optional paid extra appears to be checked by default, which can add unwanted charges unless the user notices and unchecks it.',
        evidence: {
          selector: getElementSelector(control),
          snippet: truncateSnippet(contextText),
          detail: `Signals: ${cues.join('; ')}.`,
        },
      });
    }

    return findings;
  },
};
