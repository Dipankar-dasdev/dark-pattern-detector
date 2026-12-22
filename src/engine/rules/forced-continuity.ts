import { getElementSelector, getVisibleText, isElementVisible } from '../../shared/dom-utils';
import type { Confidence, DetectionRule, Finding, Severity } from '../../shared/types';

const CONTAINER_SELECTOR = 'section, article, aside, form, dialog, [role="dialog"], div';
const NON_MARKETING_ANCESTORS = 'nav, footer, code, pre';
const MAX_CONTAINER_TEXT_LENGTH = 900;
const MAX_SNIPPET_LENGTH = 180;

const TRIAL_INTRO_PATTERN =
  /\b(\d+-?day\s+free\s+trial|free\s+trial|try\s+(?:it\s+)?free|start\s+(?:your\s+)?free\s+trial|\$0(?:\.00)?\s+today|introductory\s+offer|first\s+month\s+free)\b/i;

const AUTO_RENEWAL_PATTERN =
  /\b(auto-?renew(?:s|al|ing)?|automatically\s+(?:renew|renews|billed|charged|continues)|recurs?\s+(?:monthly|annually|yearly|every)|billed\s+(?:monthly|annually|yearly|every)|subscription\s+converts|after\s+(?:your\s+)?trial)\b/i;

const RECURRING_CHARGE_PATTERN =
  /(?:[$€£¥]|USD|EUR|GBP)\s*\d[\d,]*(?:\.\d{2})?\s*(?:\/\s*(?:mo|month|yr|year|wk|week)|per\s+(?:month|year|week)|monthly|annually|yearly)|(?:then|at|to)\s+(?:[$€£¥]|USD|EUR|GBP)\s*\d[\d,]*(?:\.\d{2})?\b/i;

const CANCELLATION_FRICTION_PATTERN =
  /\b(cancel\s+by\s+calling|call\s+(?:support\s+)?to\s+cancel|email\s+to\s+cancel|cancel\s+at\s+least\s+\d+\s+days?\s+before|unless\s+(?:you\s+)?cancel(?:led)?|no\s+refunds?)\b/i;

const SAFE_DISCLOSURE_PATTERN =
  /\b(no\s+credit\s+card\s+required|does\s+not\s+auto-?renew|won'?t\s+auto-?renew|no\s+automatic\s+renewal|one-?time\s+payment\s+only)\b/i;

const DEEMPHASIZED_CLASS_PATTERN = /\b(fine-?print|footnote|disclaimer|terms-?note|legal-?note)\b/i;

interface ContinuityEvaluation {
  readonly severity: Severity;
  readonly confidence: Confidence;
  readonly cueCount: number;
  readonly text: string;
  readonly detail: string;
}

function truncateSnippet(text: string): string {
  if (text.length <= MAX_SNIPPET_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_SNIPPET_LENGTH - 3)}...`;
}

function parsePixelFontSize(value: string): number | null {
  if (!value.endsWith('px')) {
    return null;
  }
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function hasCollapsedContinuityDisclosure(container: Element): boolean {
  const collapsedDetails = Array.from(container.querySelectorAll('details:not([open])'));
  for (const details of collapsedDetails) {
    if (!isElementVisible(details)) {
      continue;
    }
    const rawText = (details.textContent ?? '').trim();
    if (AUTO_RENEWAL_PATTERN.test(rawText) || RECURRING_CHARGE_PATTERN.test(rawText)) {
      return true;
    }
  }

  const collapsedToggles = Array.from(container.querySelectorAll('[aria-expanded="false"]'));
  for (const toggle of collapsedToggles) {
    if (!isElementVisible(toggle)) {
      continue;
    }
    const controlsId = toggle.getAttribute('aria-controls');
    if (!controlsId) {
      continue;
    }
    const target = container.ownerDocument.getElementById(controlsId);
    if (target) {
      const targetText = (target.textContent ?? '').trim();
      if (AUTO_RENEWAL_PATTERN.test(targetText) || RECURRING_CHARGE_PATTERN.test(targetText)) {
        return true;
      }
    }
  }

  return false;
}

function isDeemphasizedElement(el: Element, containerFontSize: number | null): boolean {
  const tag = el.tagName.toUpperCase();
  if (tag === 'SMALL' || tag === 'SUB') {
    return true;
  }

  const className = el.getAttribute('class') ?? '';
  if (DEEMPHASIZED_CLASS_PATTERN.test(className)) {
    return true;
  }

  const view = el.ownerDocument?.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    const style = view.getComputedStyle(el);
    const elFontSize = parsePixelFontSize(style.fontSize);
    if (elFontSize !== null) {
      if (elFontSize <= 11) {
        return true;
      }
      if (containerFontSize !== null && elFontSize < containerFontSize * 0.8) {
        return true;
      }
    }

    const opacity = Number.parseFloat(style.opacity);
    if (Number.isFinite(opacity) && opacity > 0 && opacity <= 0.65) {
      return true;
    }
  }

  return false;
}

function hasDeemphasizedContinuityText(container: Element): boolean {
  const view = container.ownerDocument?.defaultView;
  const containerFontSize =
    view && typeof view.getComputedStyle === 'function'
      ? parsePixelFontSize(view.getComputedStyle(container).fontSize)
      : null;

  const descendants = Array.from(container.querySelectorAll('*'));
  for (const el of descendants) {
    if (!isElementVisible(el) || !isDeemphasizedElement(el, containerFontSize)) {
      continue;
    }
    const text = getVisibleText(el);
    if (AUTO_RENEWAL_PATTERN.test(text) || RECURRING_CHARGE_PATTERN.test(text)) {
      return true;
    }
  }

  return false;
}

function evaluateContainer(container: Element): ContinuityEvaluation | null {
  if (container.closest(NON_MARKETING_ANCESTORS) !== null) {
    return null;
  }

  if (!isElementVisible(container)) {
    return null;
  }

  const text = getVisibleText(container);
  if (text.length === 0 || text.length > MAX_CONTAINER_TEXT_LENGTH) {
    return null;
  }

  const trialMatch = text.match(TRIAL_INTRO_PATTERN);
  const autoRenewalMatch = text.match(AUTO_RENEWAL_PATTERN);
  const recurringChargeMatch = text.match(RECURRING_CHARGE_PATTERN);
  const frictionMatch = text.match(CANCELLATION_FRICTION_PATTERN);
  const collapsedDisclosure = hasCollapsedContinuityDisclosure(container);
  const deemphasizedDisclosure = hasDeemphasizedContinuityText(container);

  // Safe-disclosure wording only excludes containers that lack contradictory auto-renewal/collapsed evidence.
  if (
    SAFE_DISCLOSURE_PATTERN.test(text) &&
    autoRenewalMatch === null &&
    !collapsedDisclosure
  ) {
    return null;
  }

  // Require at least one continuity/trial context; standalone small text or standalone friction never triggers.
  if (!trialMatch && !autoRenewalMatch && !collapsedDisclosure) {
    return null;
  }

  const hasFinePrintTriad =
    trialMatch !== null &&
    (recurringChargeMatch !== null || autoRenewalMatch !== null) &&
    deemphasizedDisclosure;

  const hasCollapsedTrap =
    collapsedDisclosure && (trialMatch !== null || autoRenewalMatch !== null || recurringChargeMatch !== null);

  const hasTrialConversionFriction =
    trialMatch !== null &&
    (autoRenewalMatch !== null || recurringChargeMatch !== null) &&
    frictionMatch !== null;

  if (!hasFinePrintTriad && !hasCollapsedTrap && !hasTrialConversionFriction) {
    return null;
  }

  const cues: string[] = [];
  if (trialMatch?.[0]) {
    cues.push(`trial/intro offer ("${trialMatch[0]}")`);
  }
  if (autoRenewalMatch?.[0]) {
    cues.push(`auto-renewal ("${autoRenewalMatch[0]}")`);
  }
  if (recurringChargeMatch?.[0]) {
    cues.push(`recurring charge ("${recurringChargeMatch[0]}")`);
  }
  if (collapsedDisclosure) {
    cues.push('collapsed billing disclosure');
  }
  if (deemphasizedDisclosure) {
    cues.push('de-emphasized fine-print disclosure');
  }
  if (frictionMatch?.[0]) {
    cues.push(`cancellation friction ("${frictionMatch[0]}")`);
  }

  const severity: Severity =
    hasCollapsedTrap || (hasFinePrintTriad && frictionMatch !== null) ? 'high' : 'medium';

  const confidence: Confidence =
    hasCollapsedTrap || (hasFinePrintTriad && recurringChargeMatch !== null) ? 'high' : 'medium';

  return {
    severity,
    confidence,
    cueCount: cues.length,
    text,
    detail: `Signals: ${cues.join('; ')}.`,
  };
}

export const forcedContinuityRule: DetectionRule = {
  id: 'forced-continuity',
  category: 'forced-continuity',
  title: 'Obscured recurring billing or trial conversion',

  run(doc: Document): readonly Finding[] {
    const candidates = Array.from(doc.querySelectorAll(CONTAINER_SELECTOR));
    const matches = candidates
      .map((element) => ({ element, evaluation: evaluateContainer(element) }))
      .filter(
        (
          entry,
        ): entry is { element: Element; evaluation: ContinuityEvaluation } =>
          entry.evaluation !== null,
      );

    // Prefer the match with the most cues; break ties by keeping the innermost container.
    const deduplicated = matches.filter(
      (entry) =>
        !matches.some((other) => {
          if (other.element === entry.element) {
            return false;
          }
          if (entry.element.contains(other.element)) {
            return other.evaluation.cueCount >= entry.evaluation.cueCount;
          }
          if (other.element.contains(entry.element)) {
            return other.evaluation.cueCount > entry.evaluation.cueCount;
          }
          return false;
        }),
    );

    return deduplicated.map(({ element, evaluation }, index) => ({
      id: `forced-continuity-${index + 1}`,
      ruleId: 'forced-continuity',
      category: 'forced-continuity',
      title: 'Obscured recurring billing or trial conversion',
      severity: evaluation.severity,
      confidence: evaluation.confidence,
      explanation:
        'A free trial or introductory offer appears to convert into a recurring paid subscription with obscured, collapsed, or restrictive cancellation terms.',
      evidence: {
        selector: getElementSelector(element),
        snippet: truncateSnippet(evaluation.text),
        detail: evaluation.detail,
      },
    }));
  },
};
