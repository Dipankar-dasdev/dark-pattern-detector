import { useEffect, useState } from 'react';
import type { ScanPageResponse } from '../shared/messages';
import type { ScanReport } from '../shared/types';
import { FindingCard } from './components/FindingCard';
import {
  AlertIcon,
  ArrowRightIcon,
  BrandMark,
  CheckCircleIcon,
  GlobeIcon,
  InfoIcon,
  LockIcon,
  RefreshIcon,
  ScanIcon,
  ShieldCheckIcon,
} from './components/Icons';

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

const PATTERNS_COL_LEFT = [
  'Confirmshaming',
  'Urgency and Scarcity',
  'Hidden Costs',
  'Preselected Add-ons',
] as const;

const PATTERNS_COL_RIGHT = [
  'Forced Continuity',
  'Bait and Switch',
  'Hidden Information',
] as const;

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

function formatTabAddress(url: string | undefined): string {
  if (!url) {
    return 'Current browser tab';
  }
  if (isRestrictedUrl(url)) {
    const clean = url.split(/[?#]/)[0] ?? url;
    return clean.replace(/\/$/, '');
  }
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

export function App() {
  const [state, setState] = useState<ScanState>({ status: 'idle' });
  const [tabUrl, setTabUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    let active = true;

    async function loadActiveTab(): Promise<void> {
      try {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!active || !activeTab?.url) {
          return;
        }
        setTabUrl(activeTab.url);
        if (isRestrictedUrl(activeTab.url)) {
          setState({
            status: 'restricted',
            message:
              'Chrome does not allow extensions to scan internal or restricted browser pages.',
          });
        }
      } catch {
        // Leave default idle state if tab metadata cannot be read yet.
      }
    }

    void loadActiveTab();
    return () => {
      active = false;
    };
  }, []);

  async function handleScan(): Promise<void> {
    setState({ status: 'scanning' });

    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (activeTab?.url) {
        setTabUrl(activeTab.url);
      }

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

  const displayAddress = formatTabAddress(tabUrl);
  const showLockInBar = state.status === 'restricted' || (tabUrl !== undefined && isRestrictedUrl(tabUrl));

  return (
    <div className="popup">
      <header className="popup-header">
        <div className="popup-header__mark">
          <BrandMark size={32} />
        </div>
        <div className="popup-header__identity">
          <h1 className="popup-header__title">Dark Pattern</h1>
          <p className="popup-header__descriptor">DETECTOR</p>
        </div>
      </header>

      <div className="tab-bar">
        {showLockInBar ? (
          <LockIcon size={15} className="tab-bar__icon" />
        ) : (
          <GlobeIcon size={15} className="tab-bar__icon" />
        )}
        <span className="tab-bar__address" title={tabUrl ?? displayAddress}>
          {displayAddress}
        </span>
        <span className="tab-bar__scope">ACTIVE TAB</span>
      </div>

      <main className={`popup-content ${state.status === 'done' && state.report.findings.length > 0 ? 'popup-content--results' : ''}`}>
        {state.status === 'idle' && (
          <div className="state-block">
            <div className="state-symbol state-symbol--brand">
              <ScanIcon size={28} />
            </div>

            <div className="state-message">
              <p className="state-eyebrow">MANUAL SCAN</p>
              <h2 className="state-heading">Check this page</h2>
              <p className="state-description">
                Look for design choices that may pressure you, hide costs, or steer you toward an option.
              </p>
            </div>

            <section className="coverage-card" aria-label="Detection coverage">
              <p className="coverage-card__label">7 PATTERNS TO CHECK</p>
              <div className="coverage-card__columns">
                <ul className="coverage-list">
                  {PATTERNS_COL_LEFT.map((name) => (
                    <li key={name} className="coverage-list__item">
                      <span className="coverage-list__dot" aria-hidden="true" />
                      <span>{name}</span>
                    </li>
                  ))}
                </ul>
                <ul className="coverage-list">
                  {PATTERNS_COL_RIGHT.map((name) => (
                    <li key={name} className="coverage-list__item">
                      <span className="coverage-list__dot" aria-hidden="true" />
                      <span>{name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <div className="inline-note">
              <InfoIcon size={14} className="inline-note__icon" />
              <span>Scans only the active tab when you ask.</span>
            </div>
          </div>
        )}

        {state.status === 'scanning' && (
          <div className="state-block" role="status" aria-live="polite">
            <div className="state-symbol state-symbol--brand">
              <ScanIcon size={28} className="state-symbol__pulse" />
            </div>

            <div className="state-message">
              <p className="state-eyebrow">SCAN IN PROGRESS</p>
              <h2 className="state-heading">Checking this page…</h2>
              <p className="state-description">
                Keep this tab open while the extension looks for potential dark patterns.
              </p>
            </div>

            <section className="progress-card" aria-label="Scan progress">
              <div className="progress-card__header">
                <span className="progress-card__step">Running local checks</span>
                <span className="progress-card__status">Active</span>
              </div>
              <div className="progress-track" aria-hidden="true">
                <div className="progress-track__bar" />
              </div>
              <ul className="progress-steps">
                <li className="progress-steps__item progress-steps__item--done">
                  <CheckCircleIcon size={15} className="progress-steps__check" />
                  <span>Read active tab</span>
                </li>
                <li className="progress-steps__item progress-steps__item--active">
                  <span className="progress-steps__dot progress-steps__dot--active" aria-hidden="true" />
                  <span>Check detection rules</span>
                  <span className="progress-steps__tag">IN PROGRESS</span>
                </li>
                <li className="progress-steps__item">
                  <span className="progress-steps__dot" aria-hidden="true" />
                  <span>Prepare findings</span>
                </li>
              </ul>
            </section>
          </div>
        )}

        {state.status === 'done' && state.report.findings.length > 0 && (
          <div className="results-block">
            <div className="results-heading">
              <p className="state-eyebrow">SCAN COMPLETE</p>
              <h2 className="results-heading__title">
                {state.report.summary.totalFindings} potential{' '}
                {state.report.summary.totalFindings === 1 ? 'finding' : 'findings'}
              </h2>
            </div>

            <div className="severity-bar" role="region" aria-label="Severity breakdown">
              <div className="severity-pill severity-pill--high">
                <span className="severity-pill__dot" aria-hidden="true" />
                <span className="severity-pill__count">
                  {state.report.summary.bySeverity.high}
                </span>
                <span className="severity-pill__label">High</span>
              </div>
              <div className="severity-pill severity-pill--medium">
                <span className="severity-pill__dot" aria-hidden="true" />
                <span className="severity-pill__count">
                  {state.report.summary.bySeverity.medium}
                </span>
                <span className="severity-pill__label">Medium</span>
              </div>
              <div className="severity-pill severity-pill--low">
                <span className="severity-pill__dot" aria-hidden="true" />
                <span className="severity-pill__count">
                  {state.report.summary.bySeverity.low}
                </span>
                <span className="severity-pill__label">Low</span>
              </div>
            </div>

            <section className="findings-list" aria-label="Detected findings">
              {state.report.findings.map((finding) => (
                <FindingCard key={finding.id} finding={finding} />
              ))}
            </section>

            <div className="inline-note inline-note--compact">
              <InfoIcon size={13} className="inline-note__icon" />
              <span>
                Confidence is a signal, not proof. {state.report.rulesExecuted}{' '}
                {state.report.rulesExecuted === 1 ? 'rule' : 'rules'} checked.
              </span>
            </div>
          </div>
        )}

        {state.status === 'done' && state.report.findings.length === 0 && (
          <div className="state-block state-block--centered" role="status">
            <div className="state-symbol state-symbol--ok">
              <ShieldCheckIcon size={28} />
            </div>

            <div className="state-message">
              <p className="state-eyebrow">SCAN COMPLETE</p>
              <h2 className="state-heading">No findings detected</h2>
              <p className="state-description">
                No manipulative patterns were detected across the {state.report.rulesExecuted}{' '}
                active {state.report.rulesExecuted === 1 ? 'rule' : 'rules'} checked on this page.
              </p>
            </div>

            <div className="callout-card">
              <InfoIcon size={17} className="callout-card__icon" />
              <div className="callout-card__body">
                <p className="callout-card__title">A clean scan isn’t a guarantee</p>
                <p className="callout-card__text">
                  Patterns can appear later, such as at checkout or after opening a dialog. Scan again if the page changes.
                </p>
              </div>
            </div>
          </div>
        )}

        {state.status === 'restricted' && (
          <div className="state-block state-block--centered" role="status">
            <div className="state-symbol state-symbol--lock">
              <LockIcon size={26} />
            </div>

            <div className="state-message">
              <p className="state-eyebrow">PAGE NOT SUPPORTED</p>
              <h2 className="state-heading">This page can’t be scanned</h2>
              <p className="state-description">{state.message}</p>
            </div>

            <div className="callout-card">
              <ArrowRightIcon size={16} className="callout-card__icon" />
              <div className="callout-card__body">
                <p className="callout-card__title">How to scan a page</p>
                <p className="callout-card__text">
                  Switch to a regular website, then reopen Dark Pattern Detector.
                </p>
              </div>
            </div>
          </div>
        )}

        {state.status === 'error' && (
          <div className="state-block state-block--centered" role="alert">
            <div className="state-symbol state-symbol--warn">
              <AlertIcon size={26} />
            </div>

            <div className="state-message">
              <p className="state-eyebrow">SCAN INTERRUPTED</p>
              <h2 className="state-heading">Couldn’t finish the scan</h2>
              <p className="state-description">{state.message}</p>
            </div>

            <div className="callout-card">
              <InfoIcon size={17} className="callout-card__icon" />
              <div className="callout-card__body">
                <p className="callout-card__title">Before you retry</p>
                <p className="callout-card__text">
                  Wait for the page to finish loading, then select Try again.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="popup-footer">
        {state.status === 'idle' && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void handleScan()}
          >
            <ScanIcon size={15} />
            <span>Scan this page</span>
          </button>
        )}

        {state.status === 'scanning' && (
          <button type="button" className="btn btn--disabled" disabled>
            <ScanIcon size={15} />
            <span>Scanning…</span>
          </button>
        )}

        {state.status === 'done' && (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => void handleScan()}
          >
            <RefreshIcon size={15} />
            <span>Scan again</span>
          </button>
        )}

        {state.status === 'restricted' && (
          <div className="footer-note">
            <InfoIcon size={15} />
            <span>Only standard websites can be scanned.</span>
          </div>
        )}

        {state.status === 'error' && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void handleScan()}
          >
            <RefreshIcon size={15} />
            <span>Try again</span>
          </button>
        )}
      </footer>
    </div>
  );
}
