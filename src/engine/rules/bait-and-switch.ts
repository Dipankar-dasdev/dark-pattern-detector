import { getElementSelector, getVisibleText, isElementVisible, normalizeText } from '../../shared/dom-utils';
import type { Confidence, DetectionRule, Finding, Severity } from '../../shared/types';

const CONTAINER_SELECTOR = 'section, article, aside, form, dialog, [role="dialog"], div';
const NON_MARKETING_ANCESTORS = 'nav, footer, code, pre';
const MAX_CONTAINER_TEXT_LENGTH = 700;
const MAX_SNIPPET_LENGTH = 180;

const FREE_CTA_PATTERN =
  /(?:\b(?:free\s+(?:download|trial|gift|e-?book|access|plan|account)|download\s+free|claim\s+free|get\s+(?:it\s+)?free|start\s+free)\b|(?:^|\s)\$0(?:\.00)?(?:\s+today)?\b)/i;

const CONDITIONAL_FREE_EXCLUSION_PATTERN =
  /\b(free\s+(?:shipping|delivery|returns?|exchanges?)(?:\s+on\s+orders?\s+over)?|buy\s+one\s+get\s+one)\b/i;

const PAID_DESTINATION_HREF_PATTERN =
  /(?:^|[/?&#=])(checkout|billing|upgrade|subscribe|pay|payment|purchase|plans|cart(?=\?[^#]*(?:add=|plan=|pro|paid))|plan=(?:paid|pro|premium|annual|plus|enterprise))(?=$|[/?&#=&])/i;

const SAFE_FREE_HREF_PATTERN = /(?:^|[/?&#=])(plan=free|free-plan|free-trial|signup|register)(?=$|[/?&#=&])/i;

const CLOSE_CONTROL_LABEL_PATTERN = /^(?:×|✕|✖|x|close|dismiss|no\s+thanks|skip|not\s+now)$/i;

const PROMO_REDIRECT_HREF_PATTERN =
  /(?:^|[/?&#=])(checkout|billing|upgrade|subscribe|pricing|offer|promo|deal|buy|cart|shop)(?=$|[/?&#=&])/i;

const ADVERTISED_PRICE_PATTERN = /(?:[$€£¥])\s*(\d[\d,]*(?:\.\d{2})?)/g;

const UNAVAILABLE_SWITCH_PATTERN =
  /\b(unavailable\s+at\s+this\s+price|no\s+longer\s+available|out\s+of\s+stock|sold\s+out)\b.*\b(switch\s+to|try\s+(?:this|our)|view\s+.*\boption|upgrade\s+to|instead|alternative|bundle)\b/i;

interface BaitCandidate {
  readonly element: Element;
  readonly severity: Severity;
  readonly confidence: Confidence;
  readonly cueCount: number;
  readonly snippet: string;
  readonly detail: string;
}

function truncateSnippet(text: string): string {
  if (text.length <= MAX_SNIPPET_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_SNIPPET_LENGTH - 3)}...`;
}

function isNavigableHref(href: string): boolean {
  const trimmed = href.trim();
  if (trimmed.length === 0) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  return !lower.startsWith('#') && !lower.startsWith('javascript:');
}

function getCloseLabel(anchor: Element): string {
  const ariaLabel = normalizeText(anchor.getAttribute('aria-label') ?? '');
  if (ariaLabel.length > 0) {
    return ariaLabel;
  }
  return getVisibleText(anchor);
}

function checkMisleadingLinks(doc: Document): readonly BaitCandidate[] {
  const results: BaitCandidate[] = [];
  const anchors = Array.from(doc.querySelectorAll('a[href]'));

  for (const anchor of anchors) {
    if (anchor.closest(NON_MARKETING_ANCESTORS) !== null || !isElementVisible(anchor)) {
      continue;
    }

    const href = anchor.getAttribute('href') ?? '';
    if (!isNavigableHref(href)) {
      continue;
    }

    const visibleText = getVisibleText(anchor);
    const closeLabel = getCloseLabel(anchor);

    // 1. Misleading close/dismiss link pointing to a commercial/promo destination.
    if (
      CLOSE_CONTROL_LABEL_PATTERN.test(closeLabel) &&
      PROMO_REDIRECT_HREF_PATTERN.test(href)
    ) {
      results.push({
        element: anchor,
        severity: 'high',
        confidence: 'high',
        cueCount: 2,
        snippet: truncateSnippet(closeLabel),
        detail: `Close/dismiss link ("${closeLabel}") navigates to "${href}" instead of dismissing.`,
      });
      continue;
    }

    // 2. Explicit free / $0 CTA linked directly to a paid checkout, billing, or upgrade URL.
    if (
      visibleText.length > 0 &&
      !CONDITIONAL_FREE_EXCLUSION_PATTERN.test(visibleText) &&
      FREE_CTA_PATTERN.test(visibleText) &&
      PAID_DESTINATION_HREF_PATTERN.test(href) &&
      !SAFE_FREE_HREF_PATTERN.test(href)
    ) {
      results.push({
        element: anchor,
        severity: 'high',
        confidence: 'high',
        cueCount: 2,
        snippet: truncateSnippet(visibleText),
        detail: `Free/$0 CTA ("${visibleText}") links directly to paid destination "${href}".`,
      });
    }
  }

  return results;
}

function extractNonSavingsPrices(text: string): readonly number[] {
  const prices: number[] = [];
  const matches = text.matchAll(ADVERTISED_PRICE_PATTERN);
  for (const match of matches) {
    if (!match[1] || match.index === undefined) {
      continue;
    }
    const prefix = text.slice(Math.max(0, match.index - 18), match.index);
    if (/\b(?:save|saving|discount(?:\s+of)?)\s*$/i.test(prefix)) {
      continue;
    }
    const value = Number.parseFloat(match[1].replace(/,/g, ''));
    if (Number.isFinite(value)) {
      prices.push(value);
    }
  }
  return prices;
}

function checkCardPriceSwitches(doc: Document): readonly BaitCandidate[] {
  const containers = Array.from(doc.querySelectorAll(CONTAINER_SELECTOR));
  const rawMatches: BaitCandidate[] = [];

  for (const container of containers) {
    if (container.closest(NON_MARKETING_ANCESTORS) !== null || !isElementVisible(container)) {
      continue;
    }

    const text = getVisibleText(container);
    if (text.length === 0 || text.length > MAX_CONTAINER_TEXT_LENGTH) {
      continue;
    }

    if (CONDITIONAL_FREE_EXCLUSION_PATTERN.test(text)) {
      continue;
    }

    const switchMatch = UNAVAILABLE_SWITCH_PATTERN.exec(text);
    if (!switchMatch?.[0] || switchMatch.index === undefined) {
      continue;
    }

    const beforeSwitch = text.slice(0, switchMatch.index);
    const afterSwitch = text.slice(switchMatch.index);

    const beforePrices = extractNonSavingsPrices(beforeSwitch);
    const afterPrices = extractNonSavingsPrices(afterSwitch);

    const advertisedPrice = beforePrices[beforePrices.length - 1];
    const replacementPrice = afterPrices[0];

    if (
      advertisedPrice === undefined ||
      replacementPrice === undefined ||
      replacementPrice <= advertisedPrice
    ) {
      continue;
    }

    rawMatches.push({
      element: container,
      severity: 'medium',
      confidence: 'high',
      cueCount: 2,
      snippet: truncateSnippet(text),
      detail: `Advertised price ($${advertisedPrice.toFixed(2)}) contradicted by unavailable/switch notice to higher-priced option ($${replacementPrice.toFixed(2)}).`,
    });
  }

  // Deduplicate nested containers: prefer most cues, break ties by innermost container.
  return rawMatches.filter(
    (entry) =>
      !rawMatches.some((other) => {
        if (other.element === entry.element) {
          return false;
        }
        if (entry.element.contains(other.element)) {
          return other.cueCount >= entry.cueCount;
        }
        if (other.element.contains(entry.element)) {
          return other.cueCount > entry.cueCount;
        }
        return false;
      }),
  );
}

export const baitAndSwitchRule: DetectionRule = {
  id: 'bait-and-switch',
  category: 'bait-and-switch',
  title: 'Misleading offer or destination switch',

  run(doc: Document): readonly Finding[] {
    const candidates = [
      ...checkMisleadingLinks(doc),
      ...checkCardPriceSwitches(doc),
    ];

    return candidates.map((candidate, index) => ({
      id: `bait-and-switch-${index + 1}`,
      ruleId: 'bait-and-switch',
      category: 'bait-and-switch',
      title: 'Misleading offer or destination switch',
      severity: candidate.severity,
      confidence: candidate.confidence,
      explanation:
        'An advertised free option, close control, or listed price appears to lead directly to a contradictory paid destination or higher-priced replacement.',
      evidence: {
        selector: getElementSelector(candidate.element),
        snippet: candidate.snippet,
        detail: candidate.detail,
      },
    }));
  },
};
