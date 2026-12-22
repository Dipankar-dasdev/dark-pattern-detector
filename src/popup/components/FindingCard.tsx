import type { Finding } from '../../shared/types';

interface FindingCardProps {
  readonly finding: Finding;
}

export function FindingCard({ finding }: FindingCardProps) {
  return (
    <article className="finding-card">
      <div className="finding-card__top">
        <span className="finding-card__category">{finding.category}</span>
        <div className="finding-card__badges">
          <span className={`badge badge--severity-${finding.severity}`}>
            Severity: {finding.severity}
          </span>
          <span className="badge badge--confidence">
            Confidence: {finding.confidence}
          </span>
        </div>
      </div>

      <h3 className="finding-card__title">{finding.title}</h3>
      <p className="finding-card__explanation">{finding.explanation}</p>

      <div className="finding-card__evidence">
        <p className="finding-card__evidence-label">Evidence</p>
        <blockquote className="finding-card__snippet">
          “{finding.evidence.snippet}”
        </blockquote>
        <p className="finding-card__detail">{finding.evidence.detail}</p>
        <p className="finding-card__selector" title={finding.evidence.selector}>
          Selector: <code>{finding.evidence.selector}</code>
        </p>
      </div>
    </article>
  );
}
