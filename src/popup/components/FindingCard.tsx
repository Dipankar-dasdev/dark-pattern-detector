import type { Finding } from '../../shared/types';
import { PageIcon } from './Icons';

interface FindingCardProps {
  readonly finding: Finding;
}

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  'social-pressure': 'Confirmshaming',
  'urgency-scarcity': 'Urgency and Scarcity',
  'drip-pricing': 'Hidden Costs',
  sneaking: 'Preselected Add-ons',
  'forced-continuity': 'Forced Continuity',
  'bait-and-switch': 'Bait and Switch',
  'information-asymmetry': 'Hidden Information',
};

function formatCategoryLabel(category: string): string {
  const mapped = CATEGORY_LABELS[category];
  if (mapped) {
    return mapped;
  }
  return category
    .split('-')
    .map((part) => (part ? `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}` : ''))
    .join(' ');
}

function formatSeverity(severity: Finding['severity']): string {
  return `${severity[0]?.toUpperCase() ?? ''}${severity.slice(1)}`;
}

function formatConfidence(confidence: Finding['confidence']): string {
  return `${confidence[0]?.toUpperCase() ?? ''}${confidence.slice(1)} confidence`;
}

export function FindingCard({ finding }: FindingCardProps) {
  return (
    <article className="finding-card">
      <div className="finding-card__header">
        <span className="finding-card__category">
          {formatCategoryLabel(finding.category)}
        </span>
        <span className={`severity-badge severity-badge--${finding.severity}`}>
          {formatSeverity(finding.severity)}
        </span>
        <span className="finding-card__confidence">
          {formatConfidence(finding.confidence)}
        </span>
      </div>

      <p className="finding-card__explanation">{finding.explanation}</p>

      <div className="finding-card__evidence">
        <div className="finding-card__evidence-row">
          <PageIcon size={13} className="finding-card__evidence-icon" />
          <span className="finding-card__evidence-label">Evidence</span>
          <span className="finding-card__snippet">“{finding.evidence.snippet}”</span>
        </div>
        {finding.evidence.detail && (
          <p className="finding-card__detail">{finding.evidence.detail}</p>
        )}
        <p className="finding-card__selector" title={finding.evidence.selector}>
          <code>{finding.evidence.selector}</code>
        </p>
      </div>
    </article>
  );
}
