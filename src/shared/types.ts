export type Severity = 'low' | 'medium' | 'high';

export type Confidence = 'low' | 'medium' | 'high';

export interface FindingEvidence {
  readonly selector: string;
  readonly snippet: string;
  readonly detail: string;
}

export interface Finding {
  readonly id: string;
  readonly ruleId: string;
  readonly category: string;
  readonly title: string;
  readonly severity: Severity;
  readonly confidence: Confidence;
  readonly explanation: string;
  readonly evidence: FindingEvidence;
}

export interface DetectionRule {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  run(doc: Document): readonly Finding[];
}

export interface ScanSummary {
  readonly totalFindings: number;
  readonly bySeverity: Readonly<Record<Severity, number>>;
}

export interface ScanReport {
  readonly url: string;
  readonly title: string;
  readonly scannedAt: string;
  readonly rulesExecuted: number;
  readonly findings: readonly Finding[];
  readonly summary: ScanSummary;
}
