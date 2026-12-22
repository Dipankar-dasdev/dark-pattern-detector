import { getElementSelector, getVisibleText, isElementVisible } from '../../shared/dom-utils';
import type { Confidence, DetectionRule, Finding, Severity } from '../../shared/types';

const CONTAINER_SELECTOR = 'section, article, aside, form, dialog, [role="dialog"], div';
const NON_MARKETING_ANCESTORS = 'nav, footer, code, pre';
const MAX_CONTAINER_TEXT_LENGTH = 900;
const MAX_SNIPPET_LENGTH = 180;

const MATERIAL_RESTRICTION_PATTERN =
  /\b(new\s+customers?\s+only|valid\s+for\s+[\w\s]+\s+only|not\s+valid\s+in|excludes?\s+[\w\s]+(?:states?|regions?|countries)|minimum\s+(?:purchase|spend|order|commitment)|early\s+termination|binding\s+arbitration|waive\s+(?:your\s+)?right|share\s+(?:your\s+)?data\s+with\s+(?:third[- ]parties|partners)|sell\s+(?:your\s+)?personal|third[- ]party\s+marketing\s+partners|non-?refundable|non-?transferable|blackout\s+dates|fair\s+use(?:\s+policy)?|throttled\s+after|capped\s+at|forfeits?)\b/i;

const HIGH_SEVERITY_RESTRICTION_PATTERN =
  /\b(binding\s+arbitration|waive\s+(?:your\s+)?right|early\s+termination|minimum\s+commitment|share\s+(?:your\s+)?data\s+with\s+(?:third[- ]parties|partners)|sell\s+(?:your\s+)?personal|third[- ]party\s+marketing\s+partners|forfeits?)\b/i;

const LEGAL_PAGE_HEADING_PATTERN =
  /^(?:privacy\s+policy|terms\s+(?:of\s+(?:service|use)|and\s+conditions)|legal\s+(?:notice|terms)|cookie\s+policy)$/i;

const OFFER_CONTEXT_PATTERN =
  /\b(offer|bonus|deal|discount|save\s+\d+%|free|plan|account|membership|signup|sign\s+up|join|welcome|promo|reward|account\s+access)\b/i;

const CTA_SELECTOR = 'button, a[href], [role="button"], input[type="submit"], input[type="button"]';
const DEEMPHASIZED_CLASS_PATTERN = /\b(fine-?print|footnote|disclaimer|terms-?note|legal-?note)\b/i;

interface HiddenInfoMatch {
  readonly restriction: string;
  readonly highSeverity: boolean;
  readonly mechanism: 'collapsed-details' | 'collapsed-aria' | 'fine-print';
}

interface HiddenInfoEvaluation {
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

function isLegalDocumentContainer(container: Element): boolean {
  const headings = Array.from(container.querySelectorAll('h1, h2, h3'));
  return headings.some(
    (heading) => isElementVisible(heading) && LEGAL_PAGE_HEADING_PATTERN.test(getVisibleText(heading)),
  );
}

function hasOfferOrCtaContext(container: Element, containerText: string): boolean {
  if (OFFER_CONTEXT_PATTERN.test(containerText)) {
    return true;
  }

  const hasVisibleCta = Array.from(container.querySelectorAll(CTA_SELECTOR)).some((el) =>
    isElementVisible(el),
  );
  if (hasVisibleCta) {
    return true;
  }

  return Array.from(container.querySelectorAll('h1, h2, h3, h4')).some(
    (heading) => isElementVisible(heading) && getVisibleText(heading).length > 0,
  );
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

function findObscuredMatches(container: Element): readonly HiddenInfoMatch[] {
  const matches: HiddenInfoMatch[] = [];

  // 1. Collapsed <details:not([open])>
  const collapsedDetails = Array.from(container.querySelectorAll('details:not([open])'));
  for (const details of collapsedDetails) {
    if (!isElementVisible(details)) {
      continue;
    }
    const rawText = (details.textContent ?? '').trim();
    const match = rawText.match(MATERIAL_RESTRICTION_PATTERN);
    if (match?.[0]) {
      matches.push({
        restriction: match[0],
        highSeverity: HIGH_SEVERITY_RESTRICTION_PATTERN.test(rawText),
        mechanism: 'collapsed-details',
      });
    }
  }

  // 2. Verified ARIA-controlled collapsed panels ([aria-expanded="false"][aria-controls])
  const collapsedToggles = Array.from(
    container.querySelectorAll('[aria-expanded="false"][aria-controls]'),
  );
  for (const toggle of collapsedToggles) {
    if (!isElementVisible(toggle)) {
      continue;
    }
    const controlsId = toggle.getAttribute('aria-controls')?.trim() ?? '';
    if (controlsId.length === 0) {
      continue;
    }
    const panel = container.ownerDocument.getElementById(controlsId);
    if (!panel || !container.contains(panel)) {
      continue;
    }
    const panelText = (panel.textContent ?? '').trim();
    const match = panelText.match(MATERIAL_RESTRICTION_PATTERN);
    if (match?.[0]) {
      matches.push({
        restriction: match[0],
        highSeverity: HIGH_SEVERITY_RESTRICTION_PATTERN.test(panelText),
        mechanism: 'collapsed-aria',
      });
    }
  }

  // 3. De-emphasized fine print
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
    const elText = getVisibleText(el);
    const match = elText.match(MATERIAL_RESTRICTION_PATTERN);
    if (match?.[0]) {
      matches.push({
        restriction: match[0],
        highSeverity: HIGH_SEVERITY_RESTRICTION_PATTERN.test(elText),
        mechanism: 'fine-print',
      });
    }
  }

  return matches;
}

function evaluateContainer(container: Element): HiddenInfoEvaluation | null {
  if (container.closest(NON_MARKETING_ANCESTORS) !== null) {
    return null;
  }

  if (!isElementVisible(container)) {
    return null;
  }

  if (isLegalDocumentContainer(container)) {
    return null;
  }

  const text = getVisibleText(container);
  if (text.length === 0 || text.length > MAX_CONTAINER_TEXT_LENGTH) {
    return null;
  }

  if (!hasOfferOrCtaContext(container, text)) {
    return null;
  }

  const obscuredMatches = findObscuredMatches(container);
  if (obscuredMatches.length === 0) {
    return null;
  }

  const hasCollapsed = obscuredMatches.some(
    (m) => m.mechanism === 'collapsed-details' || m.mechanism === 'collapsed-aria',
  );
  const hasHighSeverityCondition = obscuredMatches.some((m) => m.highSeverity);

  const severity: Severity = hasCollapsed || hasHighSeverityCondition ? 'high' : 'medium';
  const confidence: Confidence = hasCollapsed ? 'high' : 'medium';

  const mechanismLabel = (mechanism: HiddenInfoMatch['mechanism']): string => {
    switch (mechanism) {
      case 'collapsed-details':
        return 'collapsed <details>';
      case 'collapsed-aria':
        return 'collapsed ARIA panel';
      case 'fine-print':
        return 'de-emphasized fine print';
    }
  };

  const uniqueCues = Array.from(
    new Set(
      obscuredMatches.map(
        (m) => `${mechanismLabel(m.mechanism)} ("${m.restriction}")`,
      ),
    ),
  );

  return {
    severity,
    confidence,
    cueCount: uniqueCues.length + 1, // +1 for verified offer/CTA context
    text,
    detail: `Signals: offer/CTA context; obscured material conditions via ${uniqueCues.join('; ')}.`,
  };
}

export const hiddenInformationRule: DetectionRule = {
  id: 'hidden-information',
  category: 'information-asymmetry',
  title: 'Obscured material conditions or restrictions',

  run(doc: Document): readonly Finding[] {
    const candidates = Array.from(doc.querySelectorAll(CONTAINER_SELECTOR));
    const matches = candidates
      .map((element) => ({ element, evaluation: evaluateContainer(element) }))
      .filter(
        (
          entry,
        ): entry is { element: Element; evaluation: HiddenInfoEvaluation } =>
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
      id: `hidden-information-${index + 1}`,
      ruleId: 'hidden-information',
      category: 'information-asymmetry',
      title: 'Obscured material conditions or restrictions',
      severity: evaluation.severity,
      confidence: evaluation.confidence,
      explanation:
        'Material eligibility, commitment, data-sharing, or usage restrictions appear tucked into collapsed disclosures or de-emphasized fine print inside an offer or signup.',
      evidence: {
        selector: getElementSelector(element),
        snippet: truncateSnippet(evaluation.text),
        detail: evaluation.detail,
      },
    }));
  },
};
