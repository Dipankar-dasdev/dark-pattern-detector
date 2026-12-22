import { useState } from 'react';
import type { ScanPageResponse } from '../shared/messages';
import type { ScanReport } from '../shared/types';
import { FindingCard } from './components/FindingCard';

type ScanState =
  | { readonly status: 'idle' }
  | { readonly status: 'scanning' }
  | { readonly status: 'restricted'; readonly message: string }
  | { readonly status: 'done'; readonly report: ScanReport }
  | { readonly status: 'error'; readonly message: string };

const RESTRICTED_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'edge://',
  'about:',
  'https://chrome.google.com/webstore',
  'https://chromewebstore.google.com',
];

function isRestrictedUrl(url: string): boolean {
  return RESTRICTED_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function isScannableUrl(url: string | undefined): url is string {
  if (!url) {
    return false;
  }
  if (isRestrictedUrl(url)) {
    return false;
  }
  return url.startsWith('http://') || url.startsWith('https://');
}

export function App() {
  const [state, setState] = useState<ScanState>({ status: 'idle' });

  async function handleScan(): Promise<void> {
    setState({ status: 'scanning' });

    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (!activeTab?.id) {
        setState({ status: 'error', message: 'No active browser tab found.' });
        return;
      }

      if (!isScannableUrl(activeTab.url)) {
        setState({
          status: 'restricted',
          message:
            'Browser-internal and restricted pages cannot be scanned. Navigate to a regular http or https webpage and try again.',
        });
        return;
      }

      await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['content.js'],
      });

      const response = (await chrome.tabs.sendMessage(activeTab.id, {
        type: 'SCAN_PAGE',
      })) as ScanPageResponse | undefined;

      if (!response) {
        setState({
          status: 'error',
          message: 'No response from the page scanner. Reload the page and try again.',
        });
        return;
      }

      if (!response.ok) {
        setState({ status: 'error', message: response.error });
        return;
      }

      setState({ status: 'done', report: response.report });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to scan the active page.';
      setState({ status: 'error', message });
    }
  }

  const buttonLabel =
    state.status === 'scanning'
      ? 'Scanning…'
      : state.status === 'done'
        ? 'Rescan Page'
        : 'Scan Page';

  return (
    <main className="popup">
      <header className="popup__header">
        <h1 className="popup__title">Dark Pattern Detector</h1>
        <p className="popup__subtitle">
          On-demand DOM inspection for potentially manipulative design patterns.
        </p>
      </header>

      <button
        type="button"
        className="popup__button"
        onClick={() => void handleScan()}
        disabled={state.status === 'scanning'}
      >
        {state.status === 'scanning' && <span className="popup__spinner" aria-hidden="true" />}
        <span>{buttonLabel}</span>
      </button>

      {state.status === 'idle' && (
        <section className="popup__panel popup__panel--idle">
          <p className="popup__panel-text">
            Click <strong>Scan Page</strong> to inspect the active tab locally. No data leaves your browser.
          </p>
        </section>
      )}

      {state.status === 'restricted' && (
        <section className="popup__panel popup__panel--warn" role="status">
          <p className="popup__panel-title">Page restricted</p>
          <p className="popup__panel-text">{state.message}</p>
        </section>
      )}

      {state.status === 'error' && (
        <section className="popup__panel popup__panel--error" role="alert">
          <p className="popup__panel-title">Scan failed</p>
          <p className="popup__panel-text">{state.message}</p>
        </section>
      )}

      {state.status === 'done' && (
        <div className="popup__results">
          <section className="summary" aria-label="Scan summary">
            <div className="summary__header">
              <span className="summary__total">
                {state.report.summary.totalFindings}{' '}
                {state.report.summary.totalFindings === 1 ? 'finding' : 'findings'}
              </span>
              <span className="summary__meta">
                {state.report.rulesExecuted}{' '}
                {state.report.rulesExecuted === 1 ? 'rule' : 'rules'} checked
              </span>
            </div>

            {state.report.title && (
              <p className="summary__page" title={state.report.url}>
                {state.report.title}
              </p>
            )}

            <div className="summary__counts">
              <span className="summary__pill summary__pill--high">
                High: {state.report.summary.bySeverity.high}
              </span>
              <span className="summary__pill summary__pill--medium">
                Medium: {state.report.summary.bySeverity.medium}
              </span>
              <span className="summary__pill summary__pill--low">
                Low: {state.report.summary.bySeverity.low}
              </span>
            </div>
          </section>

          {state.report.findings.length === 0 ? (
            <section className="popup__panel popup__panel--ok" role="status">
              <p className="popup__panel-title">No patterns flagged</p>
              <p className="popup__panel-text">
                No manipulative patterns were detected across the {state.report.rulesExecuted}{' '}
                active {state.report.rulesExecuted === 1 ? 'rule' : 'rules'} checked on this page.
              </p>
            </section>
          ) : (
            <section className="findings-list" aria-label="Detected findings">
              {state.report.findings.map((finding) => (
                <FindingCard key={finding.id} finding={finding} />
              ))}
            </section>
          )}
        </div>
      )}
    </main>
  );
}
