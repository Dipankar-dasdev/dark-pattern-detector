import { getElementSelector, getVisibleText, isElementVisible } from '../../shared/dom-utils';
import type { Confidence, DetectionRule, Finding, Severity } from '../../shared/types';

const CONTAINER_SELECTOR =
  'section, article, aside, form, dialog, [role="dialog"], div';

const MAX_CONTAINER_TEXT_LENGTH = 900;
const MAX_SNIPPET_LENGTH = 180;

const CURRENCY_AMOUNT_PATTERN = /(?:[$€£¥]|USD|EUR|GBP)\s*\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{2})?\s*(?:USD|EUR|GBP)/i;

const MANDATORY_FEE_PATTERN =
  /\b(service\s+fee|booking\s+fee|convenience\s+fee|processing\s+fee|handling\s+fee|facility\s+fee|resort\s+fee|cleaning\s+fee|admin(?:istrative)?\s+fee|platform\s+fee|order\s+fee|ticketing\s+fee|mandatory\s+fee|surcharge)\b/i;

const LATE_STEP_CONTEXT_PATTERN =
  /\b(checkout|payment|review\s*(?:&|and)?\s*pay|complete\s+(?:your\s+)?(?:booking|order|purchase)|final\s+step|step\s*[2-9]\b|order\s+review)\b/i;

const LATE_DISCLOSURE_PHRASE_PATTERN =
  /\b(added\s+at\s+checkout|applied\s+at\s+checkout|calculated\s+at\s+checkout|revealed\s+at\s+checkout|before\s+fees|excluding\s+(?:mandatory\s+)?fees|excludes\s+(?:mandatory\s+)?fees|plus\s+(?:mandatory\s+)?(?:service|booking|resort|handling|processing)\s+fees?|additional\s+mandatory\s+fee)\b/i;

const UPFRONT_EXCLUSION_PATTERN =
  /\b(no\s+hidden\s+fees|all\s+fees\s+included|includes?\s+all\s+taxes\s+and\s+fees|free\s+cancellation)\b/i;

const NON_MARKETING_ANCESTORS = 'nav, footer, code, pre';

interface HiddenCostEvaluation {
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

function hasCollapsedFeeDisclosure(container: Element): boolean {
  const collapsedDetails = Array.from(container.querySelectorAll('details:not([open])'));
  for (const details of collapsedDetails) {
    if (!isElementVisible(details)) {
      continue;
    }
    const rawText = (details.textContent ?? '').trim();
    if (MANDATORY_FEE_PATTERN.test(rawText)) {
      return true;
    }
  }

  const collapsedToggles = Array.from(container.querySelectorAll('[aria-expanded="false"]'));
  for (const toggle of collapsedToggles) {
    if (!isElementVisible(toggle)) {
      continue;
    }
    const label = getVisibleText(toggle);
    if (/\b(fees?|charges?|surcharges?|breakdown)\b/i.test(label)) {
      const controlsId = toggle.getAttribute('aria-controls');
      if (controlsId) {
        const target = container.ownerDocument.getElementById(controlsId);
        if (target && MANDATORY_FEE_PATTERN.test(target.textContent ?? '')) {
          return true;
        }
      }
    }
  }

  return false;
}

function hasLateStepAttribute(container: Element): boolean {
  const stepAttr =
    container.getAttribute('data-step') ??
    container.getAttribute('data-checkout-step') ??
    '';
  if (/^(payment|review|checkout|final|[2-9])$/i.test(stepAttr.trim())) {
    return true;
  }

  const heading = container.querySelector('h1, h2, h3, h4');
  if (heading && isElementVisible(heading)) {
    return LATE_STEP_CONTEXT_PATTERN.test(getVisibleText(heading));
  }

  return false;
}

function evaluateContainer(container: Element): HiddenCostEvaluation | null {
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

  if (UPFRONT_EXCLUSION_PATTERN.test(text)) {
    return null;
  }

  const feeMatch = text.match(MANDATORY_FEE_PATTERN);
  const latePhraseMatch = text.match(LATE_DISCLOSURE_PHRASE_PATTERN);
  const collapsedFee = hasCollapsedFeeDisclosure(container);

  if (!feeMatch && !latePhraseMatch && !collapsedFee) {
    return null;
  }

  const hasAmount = CURRENCY_AMOUNT_PATTERN.test(text);
  const inLateStep = hasLateStepAttribute(container) || LATE_STEP_CONTEXT_PATTERN.test(text);

  const cues: string[] = [];
  if (feeMatch?.[0]) {
    cues.push(`mandatory fee ("${feeMatch[0]}")`);
  }
  if (hasAmount) {
    cues.push('monetary amount');
  }
  if (latePhraseMatch?.[0]) {
    cues.push(`late-disclosure wording ("${latePhraseMatch[0]}")`);
  }
  if (collapsedFee) {
    cues.push('collapsed fee breakdown');
  }
  if (inLateStep) {
    cues.push('late checkout/booking context');
  }

  // Require contextual late-reveal evidence:
  // 1. Collapsed fee disclosure (always suspicious when hiding mandatory fees), OR
  // 2. Explicit late-disclosure wording (e.g. "added at checkout", "excludes mandatory fees"), OR
  // 3. A mandatory non-tax/non-shipping fee with a monetary amount inside a late checkout/payment step.
  const hasContextualTrigger =
    collapsedFee ||
    latePhraseMatch !== null ||
    (feeMatch !== null && hasAmount && inLateStep);

  if (!hasContextualTrigger) {
    return null;
  }

  const severity: Severity =
    collapsedFee || (latePhraseMatch !== null && feeMatch !== null) ? 'high' : 'medium';
  const confidence: Confidence =
    collapsedFee || latePhraseMatch !== null ? 'high' : 'medium';

  return {
    severity,
    confidence,
    cueCount: cues.length,
    text,
    detail: `Signals: ${cues.join('; ')}.`,
  };
}

export const hiddenCostsRule: DetectionRule = {
  id: 'hidden-costs',
  category: 'drip-pricing',
  title: 'Late-revealed mandatory fees or hidden costs',

  run(doc: Document): readonly Finding[] {
    const candidates = Array.from(doc.querySelectorAll(CONTAINER_SELECTOR));
    const matches = candidates
      .map((element) => ({ element, evaluation: evaluateContainer(element) }))
      .filter(
        (
          entry,
        ): entry is { element: Element; evaluation: HiddenCostEvaluation } =>
          entry.evaluation !== null,
      );

    // Prefer the match with the strongest detail/cues; break ties by keeping the innermost container.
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
      id: `hidden-costs-${index + 1}`,
      ruleId: 'hidden-costs',
      category: 'drip-pricing',
      title: 'Potential late-revealed mandatory fee',
      severity: evaluation.severity,
      confidence: evaluation.confidence,
      explanation:
        'Additional mandatory fees or surcharges appear to be deferred to a late checkout step or tucked into a collapsed disclosure rather than included in the upfront price.',
      evidence: {
        selector: getElementSelector(element),
        snippet: truncateSnippet(evaluation.text),
        detail: evaluation.detail,
      },
    }));
  },
};
