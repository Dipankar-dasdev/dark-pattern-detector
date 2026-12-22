import type { ScanReport } from './types';

export interface ScanPageRequest {
  readonly type: 'SCAN_PAGE';
}

export type ExtensionRequest = ScanPageRequest;

export type ScanPageResponse =
  | {
      readonly ok: true;
      readonly report: ScanReport;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export function isScanPageRequest(message: unknown): message is ScanPageRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    (message as { type: unknown }).type === 'SCAN_PAGE'
  );
}
