import * as React from 'react';
import { useState, useEffect } from 'react';
import { Loader2, MapPin, X } from 'lucide-react';
import { getPwaSettings, saveLocations } from '../services/api';
import { getLocationPermission, readPosition, startTracking, stopTracking } from '../utils/location';

const ALLOWED_KEY = 'van-location-allowed'; // location was allowed once on this phone
const SETTINGS_KEY = 'van-location-settings'; // for opening the app offline

const loadSettings = async () => {
  const settings = await getPwaSettings();
  if (settings?.track_location === undefined) {
    // Server not reachable: use what it said last time
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    } catch {
      return {};
    }
  }
  const { track_location, location_interval } = settings;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ track_location, location_interval }));
  return settings;
};

/** Asks for location once, when the app is set up, then tracks for as long as the driver is logged in. */
function LocationSetup() {
  const [step, setStep] = useState('hidden'); // hidden | ask | asking | denied | unavailable
  const [interval, setIntervalSeconds] = useState(30);

  useEffect(() => {
    let active = true;
    (async () => {
      const settings = await loadSettings();
      if (!active || !settings.track_location) return;
      const seconds = settings.location_interval || 30;
      setIntervalSeconds(seconds);
      const permission = await getLocationPermission();
      if (!active) return;
      if (permission === 'granted' || (permission === 'prompt' && localStorage.getItem(ALLOWED_KEY))) {
        startTracking(saveLocations, seconds);
      } else {
        setStep(permission === 'prompt' ? 'ask' : permission);
      }
    })();
    return () => {
      active = false;
      stopTracking();
    };
  }, []);

  const handleAllow = async () => {
    setStep('asking');
    const { error } = await readPosition(60000);
    if (error === 1) {
      setStep('denied');
      return;
    }
    // Any other error means it is allowed but there is no signal yet
    localStorage.setItem(ALLOWED_KEY, '1');
    startTracking(saveLocations, interval);
    setStep('hidden');
  };

  if (step === 'hidden') return null;

  const messages = {
    ask: 'Your position is shared with your company while you are logged in and the app is open. It stops when you log out.',
    asking: 'Choose Allow when your phone asks.',
    denied: 'Location is blocked for this app. Allow it in your phone or browser settings, then reopen the app. You can keep working without it.',
    unavailable: 'This phone or connection cannot share its location. You can keep working without it.',
  };

  return (
    <div className="install-prompt" style={{ zIndex: 1001 }} role="dialog" aria-label="Location">
      <div className="install-prompt-content">
        <div className="install-prompt-icon">
          <MapPin size={24} />
        </div>
        <div className="install-prompt-text">
          <div className="install-prompt-title">Share Location</div>
          <div className="install-prompt-description">{messages[step]}</div>
        </div>
        <div className="install-prompt-actions">
          {(step === 'ask' || step === 'asking') && (
            <button className="btn btn-primary btn-sm" onClick={handleAllow} disabled={step === 'asking'}>
              {step === 'asking' ? <Loader2 size={16} className="animate-spin" /> : 'Allow Location'}
            </button>
          )}
          <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setStep('hidden')} title="Dismiss">
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default LocationSetup;
