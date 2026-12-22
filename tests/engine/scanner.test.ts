import { describe, expect, it } from 'vitest';
import { scanDocument } from '../../src/engine/scanner';
import type { DetectionRule } from '../../src/shared/types';

describe('scanDocument', () => {
  it('returns a valid empty report for an empty document with default rules', () => {
    const doc = document.implementation.createHTMLDocument('');
    const report = scanDocument(doc);

    expect(report.title).toBe('');
    expect(report.rulesExecuted).toBe(6);
    expect(report.findings).toEqual([]);
    expect(report.summary).toEqual({
      totalFindings: 0,
      bySeverity: { low: 0, medium: 0, high: 0 },
    });
    expect(Number.isNaN(Date.parse(report.scannedAt))).toBe(false);
  });

  it('extracts normalized page metadata safely', () => {
    const doc = document.implementation.createHTMLDocument('  Checkout   Page\n\tStep 1  ');
    const report = scanDocument(doc, []);

    expect(report.title).toBe('Checkout Page Step 1');
    expect(typeof report.url).toBe('string');
  });

  it('handles a document missing location without throwing', () => {
    const doc = document.implementation.createHTMLDocument('Detached Doc');
    const report = scanDocument(doc, []);

    expect(report.url).toBe('');
    expect(report.title).toBe('Detached Doc');
    expect(report.findings).toEqual([]);
  });

  it('produces a JSON-serializable report preserving separate severity and confidence', () => {
    const doc = document.implementation.createHTMLDocument('Test Page');
    const syntheticRule: DetectionRule = {
      id: 'test-rule',
      category: 'synthetic',
      title: 'Synthetic Rule',
      run: () => [
        {
          id: 'finding-1',
          ruleId: 'test-rule',
          category: 'synthetic',
          title: 'Synthetic Finding',
          severity: 'high',
          confidence: 'low',
          explanation: 'Used only to verify the scanner report contract.',
          evidence: {
            selector: '#cta',
            snippet: 'Continue',
            detail: 'Synthetic contract verification.',
          },
        },
        {
          id: 'finding-2',
          ruleId: 'test-rule',
          category: 'synthetic',
          title: 'Second Synthetic Finding',
          severity: 'low',
          confidence: 'high',
          explanation: 'Confirms independent severity counting.',
          evidence: {
            selector: '#note',
            snippet: 'Details',
            detail: 'Synthetic contract verification.',
          },
        },
      ],
    };

    const report = scanDocument(doc, [syntheticRule]);
    const serialized = JSON.parse(JSON.stringify(report)) as typeof report;

    expect(serialized).toEqual(report);
    expect(serialized.rulesExecuted).toBe(1);
    expect(serialized.summary).toEqual({
      totalFindings: 2,
      bySeverity: { low: 1, medium: 0, high: 1 },
    });
    expect(serialized.findings[0]?.severity).toBe('high');
    expect(serialized.findings[0]?.confidence).toBe('low');
    expect(serialized.findings[1]?.severity).toBe('low');
    expect(serialized.findings[1]?.confidence).toBe('high');
  });
});
