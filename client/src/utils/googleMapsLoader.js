let mapsLoadPromise = null;

export const getGoogleMapsBrowserKey = () => {
  const key = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  if (!key || key.includes('your-')) return '';
  return key;
};

export const hasGoogleMapsBrowserKey = () => Boolean(getGoogleMapsBrowserKey());

/**
 * Dynamically loads Google Maps JavaScript API with Places & Geocoding libraries
 * using strictly the public HTTP-referrer-restricted browser key (`VITE_GOOGLE_MAPS_API_KEY`).
 */
export const loadGoogleMapsApi = () => {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser window unavailable.'));
  }

  if (window.google?.maps?.places && window.google?.maps?.Geocoder) {
    return Promise.resolve(window.google.maps);
  }

  const apiKey = getGoogleMapsBrowserKey();
  if (!apiKey) {
    return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY_MISSING'));
  }

  if (mapsLoadPromise) {
    return mapsLoadPromise;
  }

  mapsLoadPromise = new Promise((resolve, reject) => {
    const callbackName = '__vbGoogleMapsInit';
    const existingScript = document.querySelector('script[data-vb-gmaps="true"]');

    const cleanup = () => {
      try {
        delete window[callbackName];
      } catch {}
    };

    const fail = (err) => {
      cleanup();
      mapsLoadPromise = null;
      reject(err);
    };

    const timer = setTimeout(() => {
      fail(new Error('Timed out loading Google Maps JavaScript API.'));
    }, 10000);

    window.gm_authFailure = () => {
      clearTimeout(timer);
      fail(new Error('Google Maps API key authentication or referrer restriction failed.'));
    };

    window[callbackName] = () => {
      clearTimeout(timer);
      cleanup();
      if (window.google?.maps?.places) {
        resolve(window.google.maps);
      } else {
        mapsLoadPromise = null;
        reject(new Error('Google Maps Places library failed to initialize.'));
      }
    };

    if (existingScript) {
      return;
    }

    const script = document.createElement('script');
    script.dataset.vbGmaps = 'true';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&libraries=places&region=IN&callback=${callbackName}`;
    script.onerror = () => {
      clearTimeout(timer);
      fail(new Error('Failed to load Google Maps JavaScript API script.'));
    };
    document.head.appendChild(script);
  });

  return mapsLoadPromise;
};

/**
 * Extracts structured Indian address fields (Complete Address, Area, City, State, PIN Code, Lat/Lng)
 * from a Google Maps PlacesResult or GeocoderResult.
 */
export const extractAddressFromGooglePlace = (placeOrResult) => {
  if (!placeOrResult) return null;
  const comps = Array.isArray(placeOrResult.address_components)
    ? placeOrResult.address_components
    : [];

  const pick = (types) => {
    const found = comps.find((c) => types.some((t) => c.types?.includes(t)));
    return found ? found.long_name : '';
  };

  const subpremise = pick(['subpremise', 'premise']);
  const streetNum = pick(['street_number']);
  const route = pick(['route']);
  const area =
    pick(['sublocality_level_1', 'sublocality_level_2', 'sublocality', 'neighborhood']) ||
    pick(['administrative_area_level_3']);
  const city =
    pick(['locality']) ||
    pick(['administrative_area_level_2']) ||
    area;
  const state = pick(['administrative_area_level_1']) || 'Maharashtra';
  const pincode = pick(['postal_code']).replace(/\D/g, '').slice(0, 6);

  const lineParts = [placeOrResult.name && !comps.some((c) => c.long_name === placeOrResult.name) ? placeOrResult.name : '', subpremise, streetNum, route, area].filter(Boolean);
  const addressLine1 = lineParts.join(', ') || placeOrResult.formatted_address || '';
  const formattedAddress =
    placeOrResult.formatted_address ||
    [addressLine1, city, state, pincode].filter(Boolean).join(', ');

  const loc = placeOrResult.geometry?.location;
  const latitude =
    typeof loc?.lat === 'function' ? loc.lat() : Number.isFinite(Number(loc?.lat)) ? Number(loc.lat) : null;
  const longitude =
    typeof loc?.lng === 'function' ? loc.lng() : Number.isFinite(Number(loc?.lng)) ? Number(loc.lng) : null;

  return {
    formattedAddress,
    addressLine1,
    area,
    city,
    state,
    pincode,
    latitude,
    longitude
  };
};
