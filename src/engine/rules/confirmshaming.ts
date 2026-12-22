import { getElementSelector, getVisibleText, isElementVisible, normalizeText } from '../../shared/dom-utils';
import type { Confidence, DetectionRule, Finding } from '../../shared/types';

interface ConfirmshamingPattern {
  readonly label: string;
  readonly confidence: Confidence;
  readonly regex: RegExp;
}

const CONFIRMSHAMING_PATTERNS: readonly ConfirmshamingPattern[] = [
  {
    label: 'self-deprecating opt-out phrasing',
    confidence: 'high',
    regex:
      /\b(no[,!]?\s*(thanks?[,!]?\s*)?)?i\s+(prefer|like|love|enjoy|choose|want)\s+(to\s+)?(pay(ing)?\s+full\s+price|overpay(ing)?|miss(ing)?\s+out|wast(e|ing)\s+money|stay(ing)?\s+(uninformed|in\s+the\s+dark|out\s+of\s+the\s+loop)|be(ing)?\s+left\s+behind|bad\s+deals|los(e|ing)\s+money)\b/i,
  },
  {
    label: 'explicit rejection of savings or benefits',
    confidence: 'high',
    regex:
      /\bi\s+(hate|dislike|don'?t\s+(want|like|care\s+about)|do\s+not\s+(want|like|care\s+about))\s+(saving(\s+money)?|to\s+save(\s+money)?|discounts?|deals?|good\s+deals|free\s+(stuff|shipping|gifts?|trials?))\b/i,
  },
  {
    label: 'guilt-framing decline statement',
    confidence: 'high',
    regex:
      /\bno[,!]?\s*thanks?[,!]?\s*i(?:'d|\s+would)?\s+(rather|prefer)\s+(to\s+)?(pay\s+(more|full\s+price)|lose\s+(out|money|savings|my\s+discount)|miss\s+out|stay\s+(uninformed|in\s+the\s+dark)|skip\s+savings)\b/i,
  },
  {
    label: 'dismissive pass on personal benefit',
    confidence: 'medium',
    regex:
      /\b(i'?ll|i\s+will)\s+pass\s+on\s+(saving(\s+money)?|my\s+(discount|offer|gift|savings)|this\s+(discount|deal|free\s+\w+))\b/i,
  },
  {
    label: 'FOMO-framed refusal',
    confidence: 'medium',
    regex:
      /\bno[,!]?\s*i\s+(don'?t|do\s+not)\s+want\s+(to\s+)?(improve|grow|better\s+results|exclusive\s+(deals|offers|discounts))\b/i,
  },
];

const CONTROL_SELECTOR = 'button, a, [role="button"], input[type="button"], input[type="submit"]';
const PROMPT_CONTAINER_SELECTOR = 'dialog, [role="dialog"], [role="alertdialog"], form';
const MAX_CONTROL_TEXT_LENGTH = 140;
const MAX_SNIPPET_LENGTH = 160;

function getControlLabel(element: Element): string {
  const tag = element.tagName.toUpperCase();
  if (tag === 'INPUT') {
    return normalizeText(element.getAttribute('value') ?? '');
  }
  return getVisibleText(element);
}

function truncateSnippet(text: string): string {
  if (text.length <= MAX_SNIPPET_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_SNIPPET_LENGTH - 3)}...`;
}

const LANDMARK_STOP_TAGS = new Set(['BODY', 'HTML', 'MAIN', 'HEADER', 'FOOTER', 'NAV']);

function hasCompanionControl(control: Element): boolean {
  let scope: Element | null = control.parentElement;
  for (let depth = 0; depth < 2 && scope !== null; depth += 1) {
    if (LANDMARK_STOP_TAGS.has(scope.tagName.toUpperCase())) {
      break;
    }

    const controls = Array.from(scope.querySelectorAll(CONTROL_SELECTOR)).filter(
      (candidate) =>
        candidate !== control &&
        isElementVisible(candidate) &&
        candidate.closest('nav, footer') === null,
    );
    if (controls.length > 0) {
      return true;
    }
    scope = scope.parentElement;
  }
  return false;
}

function isNavigationalAnchor(control: Element, inPromptContainer: boolean, hasCompanion: boolean): boolean {
  if (control.tagName.toUpperCase() !== 'A') {
    return false;
  }

  if (control.closest('nav, footer, article') !== null) {
    return true;
  }

  const href = (control.getAttribute('href') ?? '').trim();
  const isPageNavigationHref =
    href.length > 0 && !href.startsWith('#') && !href.toLowerCase().startsWith('javascript:');

  // An external or page-navigating <a> outside a dialog/form and without a companion CTA is likely editorial/navigational.
  return isPageNavigationHref && !inPromptContainer && !hasCompanion;
}

export const confirmshamingRule: DetectionRule = {
  id: 'confirmshaming',
  category: 'social-pressure',
  title: 'Confirmshaming language on decline control',

  run(doc: Document): readonly Finding[] {
    const findings: Finding[] = [];
    const controls = Array.from(doc.querySelectorAll(CONTROL_SELECTOR));

    for (const control of controls) {
      if (!isElementVisible(control)) {
        continue;
      }

      const inPromptContainer = control.closest(PROMPT_CONTAINER_SELECTOR) !== null;
      const hasCompanion = hasCompanionControl(control);

      if (isNavigationalAnchor(control, inPromptContainer, hasCompanion)) {
        continue;
      }

      const label = getControlLabel(control);
      if (label.length === 0 || label.length > MAX_CONTROL_TEXT_LENGTH) {
        continue;
      }

      const match = CONFIRMSHAMING_PATTERNS.find((pattern) => pattern.regex.test(label));
      if (!match) {
        continue;
      }

      const confidence: Confidence =
        match.confidence === 'medium' && (inPromptContainer || hasCompanion)
          ? 'high'
          : match.confidence;

      const contextNote = inPromptContainer
        ? ' inside a dialog/form prompt'
        : hasCompanion
          ? ' alongside a companion action'
          : '';

      findings.push({
        id: `confirmshaming-${findings.length + 1}`,
        ruleId: 'confirmshaming',
        category: 'social-pressure',
        title: 'Potentially manipulative decline wording',
        severity: 'medium',
        confidence,
        explanation:
          'This interactive option uses emotionally loaded or self-deprecating wording to discourage declining an offer.',
        evidence: {
          selector: getElementSelector(control),
          snippet: truncateSnippet(label),
          detail: `Matched ${match.label} on <${control.tagName.toLowerCase()}> control${contextNote}.`,
        },
      });
    }

    return findings;
  },
};
