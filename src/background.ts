import { PDF_URL_PATTERN, POINT_PDF_URL_PATTERN } from './layout/core.js';
interface ChromeApi {
  runtime: {
    getURL(path: string): string;
    onInstalled: { addListener(fn: () => void): void };
    onStartup: { addListener(fn: () => void): void };
  };
  declarativeNetRequest: {
    updateDynamicRules(options: { removeRuleIds: number[]; addRules: unknown[] }): Promise<void>;
  };
}
declare const chrome: ChromeApi;
async function register(): Promise<void> {
  const viewerUrl = chrome.runtime.getURL('viewer.html');
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2],
    addRules: [
      {
        id: 1,
        priority: 1,
        action: { type: 'redirect', redirect: { regexSubstitution: viewerUrl + '?id=\\1' } },
        condition: { regexFilter: PDF_URL_PATTERN, isUrlFilterCaseSensitive: true, resourceTypes: ['main_frame'] },
      },
      {
        id: 2,
        priority: 1,
        action: { type: 'redirect', redirect: { regexSubstitution: viewerUrl + '?id=\\1&kind=point' } },
        condition: {
          regexFilter: POINT_PDF_URL_PATTERN,
          isUrlFilterCaseSensitive: true,
          resourceTypes: ['main_frame'],
        },
      },
    ],
  });
}
const install = () => {
  void register().catch((error) => console.error('裁判所PDF Viewer: URL rule registration failed', error));
};
chrome.runtime.onInstalled.addListener(install);
chrome.runtime.onStartup.addListener(install);
