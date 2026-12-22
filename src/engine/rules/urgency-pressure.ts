import { getElementSelector, getVisibleText, isElementVisible } from '../../shared/dom-utils';
import type { Confidence, DetectionRule, Finding, Severity } from '../../shared/types';

const CONTAINER_SELECTOR =
  'section, article, aside, form, dialog, [role="dialog"], [role="alert"], div, p, li';
const TIMER_ELEMENT_SELECTOR =
  '[role="timer"], [data-countdown], [class*="countdown" i], [class*="timer" i]';
const CTA_SELECTOR = 'button, a, [role="button"], input[type="button"], input[type="submit"]';

const MAX_CONTAINER_TEXT_LENGTH = 600;
const MAX_SNIPPET_LENGTH = 180;

const EXCLUSION_PATTERN =
  /\b(session\s+(will\s+)?expire|verification\s+code|one-?time\s+password|\botp\b|reset\s+link|password\s+reset|2fa|two-?factor|auth(entication)?\s+token|boarding\s+closes|gate\s+closes|check-?in\s+closes|auction\s+ends|poll\s+closes|voting\s+ends|payment\s+due|invoice\s+due)\b/i;

const DEADLINE_CLAIM_PATTERN =
  /\b(offer\s+ends|deal\s+expires?|sale\s+ends|flash\s+sale|expires?\s+in|ends?\s+in|limited[- ]time|last\s+chance|act\s+now|before\s+it'?s\s+gone|hurry)\b/i;

const SCARCITY_CLAIM_PATTERN =
  /\b((only|just)\s+\d+\s+(left(?!-)|remaining(?!\s+(?:characters?|words?|bytes?))|available)|almost\s+gone|selling\s+fast|low\s+stock|high\s+demand|few\s+left)\b/i;

const TIMER_HMS_PATTERN = /\b\d{1,2}:\d{2}:\d{2}\b/;
const TIMER_MS_IN_CONTEXT_PATTERN =
  /\b(?:ends?\s+in|expires?\s+in|left|remaining|countdown|timer)\s*:?\s*\d{1,2}:\d{2}\b(?!\s*(?:am|pm|a\.m\.|p\.m\.))/i;
const TIMER_DURATION_PATTERN =
  /\b(in|within)\s+\d+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i;

const SOCIAL_PROOF_PATTERN =
  /\b\d+\s+(people|users|others|shoppers|customers|travelers|guests|visitors)\s+(are\s+)?(viewing|watching|looking|booking|buying|bought|ordered|have\s+this\s+in)\b/i;

const URGENT_CTA_PATTERN =
  /\b(claim\s+now|grab\s+(it|now|yours)|reserve\s+now|act\s+now|get\s+it\s+before)\b/i;

interface SignalMatch {
  readonly kind: 'deadline' | 'scarcity' | 'timer' | 'social-proof' | 'urgent-cta';
  readonly detail: string;
}

function truncateSnippet(text: string): string {
  if (text.length <= MAX_SNIPPET_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_SNIPPET_LENGTH - 3)}...`;
}

function hasVisibleTimerElement(container: Element): boolean {
  const candidates = Array.from(container.querySelectorAll(TIMER_ELEMENT_SELECTOR));
  return candidates.some((el) => isElementVisible(el) && getVisibleText(el).length > 0);
}

function findUrgentCta(container: Element): string | null {
  const controls = Array.from(container.querySelectorAll(CTA_SELECTOR));
  for (const control of controls) {
    if (!isElementVisible(control)) {
      continue;
    }
    const label =
      control.tagName.toUpperCase() === 'INPUT'
        ? (control.getAttribute('value') ?? '').trim()
        : getVisibleText(control);
    const match = label.match(URGENT_CTA_PATTERN);
    if (match?.[0]) {
      return match[0];
    }
  }
  return null;
}

function collectSignals(container: Element, text: string): readonly SignalMatch[] {
  const signals: SignalMatch[] = [];

  const deadlineMatch = text.match(DEADLINE_CLAIM_PATTERN);
  if (deadlineMatch?.[0]) {
    signals.push({ kind: 'deadline', detail: `deadline claim ("${deadlineMatch[0]}")` });
  }

  const scarcityMatch = text.match(SCARCITY_CLAIM_PATTERN);
  if (scarcityMatch?.[0]) {
    signals.push({ kind: 'scarcity', detail: `scarcity claim ("${scarcityMatch[0]}")` });
  }

  const hmsMatch = text.match(TIMER_HMS_PATTERN);
  const msContextMatch = text.match(TIMER_MS_IN_CONTEXT_PATTERN);
  const durationMatch = text.match(TIMER_DURATION_PATTERN);

  if (hmsMatch?.[0]) {
    signals.push({ kind: 'timer', detail: `countdown timer ("${hmsMatch[0]}")` });
  } else if (msContextMatch?.[0]) {
    signals.push({ kind: 'timer', detail: `countdown timer ("${msContextMatch[0]}")` });
  } else if (durationMatch?.[0]) {
    signals.push({ kind: 'timer', detail: `short countdown duration ("${durationMatch[0]}")` });
  } else if (hasVisibleTimerElement(container)) {
    signals.push({ kind: 'timer', detail: 'visible timer/countdown element' });
  }

  const socialMatch = text.match(SOCIAL_PROOF_PATTERN);
  if (socialMatch?.[0]) {
    signals.push({ kind: 'social-proof', detail: `activity pressure ("${socialMatch[0]}")` });
  }

  const urgentCta = findUrgentCta(container);
  if (urgentCta) {
    signals.push({ kind: 'urgent-cta', detail: `urgent CTA ("${urgentCta}")` });
  }

  return signals;
}

function evaluateContainer(container: Element): {
  readonly signals: readonly SignalMatch[];
  readonly severity: Severity;
  readonly confidence: Confidence;
  readonly text: string;
} | null {
  if (container.closest('nav, footer, code, pre') !== null) {
    return null;
  }

  if (!isElementVisible(container)) {
    return null;
  }

  const text = getVisibleText(container);
  if (text.length === 0 || text.length > MAX_CONTAINER_TEXT_LENGTH) {
    return null;
  }

  if (EXCLUSION_PATTERN.test(text)) {
    return null;
  }

  const signals = collectSignals(container, text);
  const hasPrimaryClaim = signals.some((s) => s.kind === 'deadline' || s.kind === 'scarcity');
  const hasStrongSupport = signals.some((s) => s.kind === 'timer' || s.kind === 'social-proof');
  const hasCrossClaimSupport =
    signals.some((s) => s.kind === 'deadline') && signals.some((s) => s.kind === 'scarcity');

  // Require a primary urgency/scarcity claim backed by a concrete timer, social proof, or cross-claim.
  // An urgent CTA button alone is corroborating evidence, not sufficient support by itself.
  if (!hasPrimaryClaim || (!hasStrongSupport && !hasCrossClaimSupport)) {
    return null;
  }

  const severity: Severity = signals.length >= 3 ? 'high' : 'medium';
  const confidence: Confidence = hasStrongSupport ? 'high' : 'medium';

  return { signals, severity, confidence, text };
}

export const urgencyPressureRule: DetectionRule = {
  id: 'urgency-pressure',
  category: 'urgency-scarcity',
  title: 'Urgency pressure with supporting evidence',

  run(doc: Document): readonly Finding[] {
    const candidates = Array.from(doc.querySelectorAll(CONTAINER_SELECTOR));
    const matches = candidates
      .map((element) => ({ element, evaluation: evaluateContainer(element) }))
      .filter(
        (
          entry,
        ): entry is { element: Element; evaluation: NonNullable<typeof entry.evaluation> } =>
          entry.evaluation !== null,
      );

    // Prefer the match with the most signals among nested containers; break ties
    // by keeping the innermost container to avoid duplicate nested findings.
    const deduplicated = matches.filter(
      (entry) =>
        !matches.some((other) => {
          if (other.element === entry.element) {
            return false;
          }
          if (entry.element.contains(other.element)) {
            return other.evaluation.signals.length >= entry.evaluation.signals.length;
          }
          if (other.element.contains(entry.element)) {
            return other.evaluation.signals.length > entry.evaluation.signals.length;
          }
          return false;
        }),
    );

    return deduplicated.map(({ element, evaluation }, index) => ({
      id: `urgency-pressure-${index + 1}`,
      ruleId: 'urgency-pressure',
      category: 'urgency-scarcity',
      title: 'Time or scarcity pressure detected',
      severity: evaluation.severity,
      confidence: evaluation.confidence,
      explanation:
        'This section combines an urgency or scarcity claim with supporting pressure cues (such as a countdown, live activity count, or urgent call to action).',
      evidence: {
        selector: getElementSelector(element),
        snippet: truncateSnippet(evaluation.text),
        detail: `Signals: ${evaluation.signals.map((s) => s.detail).join('; ')}.`,
      },
    }));
  },
};
