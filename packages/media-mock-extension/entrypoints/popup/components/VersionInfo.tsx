import React from 'react';
import { getMediaMockVersion } from '../utils/getMediaMockVersion';

const MEDIA_MOCK_VERSION = getMediaMockVersion();

export const VersionInfo: React.FC = () => {
  // WXT writes package.json's version into the manifest, so this can't go
  // stale. Read at render time: WXT imports the overlay entrypoint during the
  // build, where extension APIs don't exist. getManifest() is also available
  // to content scripts, where the overlay renders this component.
  const EXTENSION_VERSION = chrome.runtime.getManifest().version;
  return (
    <div className="mm-version-info">
      <div className="mm-version-item">
        <span className="mm-version-label">🔧 Extension</span>
        <span className="mm-version-value">v{EXTENSION_VERSION}</span>
      </div>
      <div className="mm-version-item">
        <span className="mm-version-label">📦 Media Mock</span>
        <span className="mm-version-value">v{MEDIA_MOCK_VERSION}</span>
      </div>
    </div>
  );
};