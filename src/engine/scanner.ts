import { normalizeText } from '../shared/dom-utils';
import type { DetectionRule, Finding, ScanReport, Severity } from '../shared/types';
import { activeRules } from './rules';

function countBySeverity(findings: readonly Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = {
    low: 0,
    medium: 0,
    high: 0,
  };

  for (const finding of findings) {
    counts[finding.severity] += 1;
  }

  return counts;
}

export function scanDocument(
  doc: Document,
  rules: readonly DetectionRule[] = activeRules,
): ScanReport {
  const findings: Finding[] = [];

  for (const rule of rules) {
    try {
      findings.push(...rule.run(doc));
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unexpected error';
      console.warn(`[Dark Pattern Detector] Rule "${rule.id}" failed: ${reason}`);
    }
  }

  return {
    url: typeof doc.location?.href === 'string' ? doc.location.href : '',
    title: typeof doc.title === 'string' ? normalizeText(doc.title) : '',
    scannedAt: new Date().toISOString(),
    rulesExecuted: rules.length,
    findings,
    summary: {
      totalFindings: findings.length,
      bySeverity: countBySeverity(findings),
    },
  };
}
