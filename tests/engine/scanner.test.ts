import { describe, expect, it, vi } from 'vitest';
import { scanDocument } from '../../src/engine/scanner';
import type { DetectionRule } from '../../src/shared/types';

describe('scanDocument', () => {
  it('returns a valid empty report for an empty document with default rules', () => {
    const doc = document.implementation.createHTMLDocument('');
    const report = scanDocument(doc);

    expect(report.title).toBe('');
    expect(report.rulesExecuted).toBe(7);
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

  it('isolates a throwing rule so subsequent rules still execute and preserve findings', () => {
    const doc = document.implementation.createHTMLDocument('Resilience Test');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const failingRule: DetectionRule = {
      id: 'broken-rule',
      category: 'synthetic',
      title: 'Broken Rule',
      run: () => {
        throw new Error('DOM read failed');
      },
    };

    const passingRule: DetectionRule = {
      id: 'healthy-rule',
      category: 'synthetic',
      title: 'Healthy Rule',
      run: () => [
        {
          id: 'ok-1',
          ruleId: 'healthy-rule',
          category: 'synthetic',
          title: 'Healthy Finding',
          severity: 'medium',
          confidence: 'high',
          explanation: 'Returned by subsequent rule.',
          evidence: {
            selector: '#ok',
            snippet: 'Item',
            detail: 'Preserved despite earlier rule failure.',
          },
        },
      ],
    };

    const report = scanDocument(doc, [failingRule, passingRule]);

    expect(report.rulesExecuted).toBe(2);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.id).toBe('ok-1');
    expect(report.summary).toEqual({
      totalFindings: 1,
      bySeverity: { low: 0, medium: 1, high: 0 },
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      '[Dark Pattern Detector] Rule "broken-rule" failed: DOM read failed',
    );

    warnSpy.mockRestore();
  });

  it('continues scanning when multiple rules throw', () => {
    const doc = document.implementation.createHTMLDocument('Multi-Failure Test');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const failOne: DetectionRule = {
      id: 'fail-1',
      category: 'synthetic',
      title: 'Fail 1',
      run: () => {
        throw new Error('Error one');
      },
    };

    const okRule: DetectionRule = {
      id: 'ok-rule',
      category: 'synthetic',
      title: 'OK Rule',
      run: () => [
        {
          id: 'kept-1',
          ruleId: 'ok-rule',
          category: 'synthetic',
          title: 'Kept Finding',
          severity: 'high',
          confidence: 'high',
          explanation: 'Preserved between failing rules.',
          evidence: {
            selector: '#kept',
            snippet: 'Sample',
            detail: 'Preserved.',
          },
        },
      ],
    };

    const failTwo: DetectionRule = {
      id: 'fail-2',
      category: 'synthetic',
      title: 'Fail 2',
      run: () => {
        throw 'Non-error thrown';
      },
    };

    const report = scanDocument(doc, [failOne, okRule, failTwo]);

    expect(report.rulesExecuted).toBe(3);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.id).toBe('kept-1');
    expect(report.summary).toEqual({
      totalFindings: 1,
      bySeverity: { low: 0, medium: 0, high: 1 },
    });
    expect(warnSpy).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenNthCalledWith(
      1,
      '[Dark Pattern Detector] Rule "fail-1" failed: Error one',
    );
    expect(warnSpy).toHaveBeenNthCalledWith(
      2,
      '[Dark Pattern Detector] Rule "fail-2" failed: Unexpected error',
    );

    warnSpy.mockRestore();
  });
});
