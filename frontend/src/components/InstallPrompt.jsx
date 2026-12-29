import * as React from 'react';
import { useState, useEffect } from 'react';
import { Download, Share, X } from 'lucide-react';

// iPhone and iPad never fire beforeinstallprompt; users must add the app from the Share menu.
// iPadOS reports itself as a Mac, but unlike a Mac it has a touch screen.
const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

const dismissedRecently = () => {
  const dismissed = parseInt(localStorage.getItem('pwa-install-dismissed'), 10);
  return Date.now() - dismissed < 7 * 24 * 60 * 60 * 1000; // false if never dismissed
};

function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // Check if app is already installed
    if (window.matchMedia('(display-mode: standalone)').matches || 
        window.navigator.standalone === true) {
      setIsInstalled(true);
      return;
    }

    if (isIOS()) {
      setShowPrompt(!dismissedRecently());
      return;
    }

    // Listen for beforeinstallprompt event
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowPrompt(!dismissedRecently());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // Check if app was just installed
    window.addEventListener('appinstalled', () => {
      setIsInstalled(true);
      setShowPrompt(false);
      setDeferredPrompt(null);
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      return;
    }

    // Show the install prompt
    deferredPrompt.prompt();

    // Wait for the user to respond
    const { outcome } = await deferredPrompt.userChoice;

    // Clear the deferredPrompt
    setDeferredPrompt(null);
    setShowPrompt(false);
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    // Store dismissal in localStorage to not show again for a while
    localStorage.setItem('pwa-install-dismissed', Date.now().toString());
  };

  const showIOSSteps = isIOS();

  if (isInstalled || !showPrompt || (!deferredPrompt && !showIOSSteps)) {
    return null;
  }

  return (
    <div className="install-prompt">
      <div className="install-prompt-content">
        <div className="install-prompt-icon">
          <Download size={24} />
        </div>
        <div className="install-prompt-text">
          <div className="install-prompt-title">Install VAN_APP</div>
          <div className="install-prompt-description">
            {showIOSSteps ? (
              <>
                Tap the Share button <Share size={14} style={{ verticalAlign: '-2px' }} aria-label="Share" /> in
                Chrome or Safari, then choose <strong>Add to Home Screen</strong>
              </>
            ) : (
              'Install this app on your device for a better experience'
            )}
          </div>
        </div>
        <div className="install-prompt-actions">
          {!showIOSSteps && (
            <button
              className="btn btn-primary btn-sm"
              onClick={handleInstallClick}
            >
              Install
            </button>
          )}
          <button
            className="btn btn-secondary btn-sm btn-icon"
            onClick={handleDismiss}
            title="Dismiss"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default InstallPrompt;

