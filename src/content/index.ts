import { scanDocument } from '../engine/scanner';
import { isScanPageRequest, type ScanPageResponse } from '../shared/messages';

const LISTENER_FLAG = '__darkPatternDetectorListenerRegistered__';

type FlaggedWindow = Window & {
  [LISTENER_FLAG]?: boolean;
};

const flaggedWindow = window as FlaggedWindow;

if (!flaggedWindow[LISTENER_FLAG]) {
  flaggedWindow[LISTENER_FLAG] = true;

  chrome.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response: ScanPageResponse) => void,
    ): boolean => {
      if (!isScanPageRequest(message)) {
        return false;
      }

      try {
        const report = scanDocument(document);
        sendResponse({ ok: true, report });
      } catch (err) {
        const messageText = err instanceof Error ? err.message : 'Unexpected scan error.';
        sendResponse({ ok: false, error: messageText });
      }

      return false;
    },
  );
}
