import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Briefcase,
  CheckCircle2,
  Crosshair,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  extractAddressFromGooglePlace,
  hasGoogleMapsBrowserKey,
  loadGoogleMapsApi,
} from '../utils/googleMapsLoader';

const DEFAULT_COORDS = { lat: 21.0077, lng: 75.5626 }; // Jalgaon regional hub default

export const LocationPickerModal = ({ isOpen, onClose }) => {
  const { user, token, deliveryLocation, setDeliveryLocation, setActivePage } = useShop();

  const [formState, setFormState] = useState({
    formattedAddress: deliveryLocation?.formattedAddress || 'Navi Peth, Jalgaon, Maharashtra 425001',
    addressLine1: deliveryLocation?.addressLine1 || 'Navi Peth',
    area: deliveryLocation?.area || 'Navi Peth',
    city: deliveryLocation?.city || 'Jalgaon',
    state: deliveryLocation?.state || 'Maharashtra',
    pincode: deliveryLocation?.pincode || '425001',
    latitude: Number.isFinite(Number(deliveryLocation?.latitude))
      ? Number(deliveryLocation.latitude)
      : DEFAULT_COORDS.lat,
    longitude: Number.isFinite(Number(deliveryLocation?.longitude))
      ? Number(deliveryLocation.longitude)
      : DEFAULT_COORDS.lng,
    label: deliveryLocation?.label || 'Home',
  });

  const [mapsStatus, setMapsStatus] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'unavailable'
  const [mapsNotice, setMapsNotice] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [pinStatus, setPinStatus] = useState(null);
  const [pinChecking, setPinChecking] = useState(false);

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [saveToAccount, setSaveToAccount] = useState(false);
  const [savePhone, setSavePhone] = useState((user?.phone || '').replace(/^\+91/, ''));
  const [savingAddress, setSavingAddress] = useState(false);
  const [error, setError] = useState('');

  const mapContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const geocoderRef = useRef(null);

  // Sync open modal state with latest global deliveryLocation
  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSaveToAccount(false);
    setSavePhone((user?.phone || '').replace(/^\+91/, ''));
    setFormState({
      formattedAddress:
        deliveryLocation?.formattedAddress ||
        `${deliveryLocation?.area ? `${deliveryLocation.area}, ` : ''}${deliveryLocation?.city || 'Jalgaon'}, ${deliveryLocation?.state || 'Maharashtra'} ${deliveryLocation?.pincode || '425001'}`,
      addressLine1: deliveryLocation?.addressLine1 || deliveryLocation?.area || deliveryLocation?.city || 'Navi Peth',
      area: deliveryLocation?.area || 'Navi Peth',
      city: deliveryLocation?.city || 'Jalgaon',
      state: deliveryLocation?.state || 'Maharashtra',
      pincode: deliveryLocation?.pincode || '425001',
      latitude: Number.isFinite(Number(deliveryLocation?.latitude))
        ? Number(deliveryLocation.latitude)
        : DEFAULT_COORDS.lat,
      longitude: Number.isFinite(Number(deliveryLocation?.longitude))
        ? Number(deliveryLocation.longitude)
        : DEFAULT_COORDS.lng,
      label: deliveryLocation?.label || 'Home',
    });
  }, [isOpen]);

  // Fetch user's saved addresses whenever logged-in user opens modal
  const loadSavedAddresses = async () => {
    if (!user) {
      setSavedAddresses([]);
      return;
    }
    setAddressesLoading(true);
    try {
      const res = await fetch('/api/auth/addresses', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.data)) {
        setSavedAddresses(data.data);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setAddressesLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && user) {
      loadSavedAddresses();
    } else if (!user) {
      setSavedAddresses([]);
    }
  }, [isOpen, user?.id]);

  // Automatic PIN Code Delivery Check whenever 6-digit PIN changes
  useEffect(() => {
    if (!isOpen) return undefined;
    const cleanPin = String(formState.pincode || '').trim();
    if (!/^\d{6}$/.test(cleanPin)) {
      setPinStatus(
        cleanPin.length > 0
          ? {
              valid: false,
              serviceable: false,
              message: 'Enter a valid 6-digit PIN code to verify delivery availability.',
            }
          : null
      );
      return undefined;
    }

    let cancelled = false;
    setPinChecking(true);
    fetch(`/api/location/check-pincode/${cleanPin}`)
      .then(async (r) => ({ ok: r.ok, data: await r.json() }))
      .then(({ data }) => {
        if (cancelled) return;
        setPinStatus(data);
        // Enrich missing city/state from server geocode when available
        if (data?.location) {
          setFormState((prev) => ({
            ...prev,
            city: prev.city || data.location.city || prev.city,
            state: prev.state || data.location.state || prev.state,
            area: prev.area || data.location.area || prev.area,
            latitude: prev.latitude ?? data.location.latitude,
            longitude: prev.longitude ?? data.location.longitude,
          }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPinStatus({
            valid: false,
            serviceable: false,
            message: 'Unable to validate PIN code right now.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setPinChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [formState.pincode, isOpen]);

  const applyGeocodedDetails = (details, latFallback, lngFallback) => {
    if (!details) return;
    setFormState((prev) => ({
      ...prev,
      formattedAddress: details.formattedAddress || prev.formattedAddress,
      addressLine1: details.addressLine1 || details.area || prev.addressLine1,
      area: details.area || details.city || prev.area,
      city: details.city || prev.city,
      state: details.state || prev.state,
      pincode: details.pincode || prev.pincode,
      latitude: details.latitude ?? latFallback ?? prev.latitude,
      longitude: details.longitude ?? lngFallback ?? prev.longitude,
    }));
  };

  const reverseGeocodeCoordinates = async (lat, lng) => {
    // 1. Prefer Google Maps JS Geocoder when loaded
    if (geocoderRef.current) {
      try {
        const res = await new Promise((resolve, reject) => {
          geocoderRef.current.geocode({ location: { lat, lng } }, (results, status) => {
            if (status === 'OK' && results && results[0]) {
              resolve(results[0]);
            } else {
              reject(new Error(`Geocoder returned ${status}`));
            }
          });
        });
        const parsed = extractAddressFromGooglePlace(res);
        applyGeocodedDetails(parsed, lat, lng);
        return;
      } catch (err) {
        setError(`Could not resolve full street address from map pin (${err.message}). Verify PIN code manually below.`);
      }
    }

    // 2. Fallback to backend restricted geocoding proxy if configured
    try {
      const resp = await fetch('/api/location/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng }),
      });
      const data = await resp.json();
      if (resp.ok && data.success && data.data) {
        applyGeocodedDetails(data.data, lat, lng);
        return;
      }
    } catch {
      // Ignore if backend server key isn't configured
    }

    setFormState((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
    }));
  };

  const panMapToCoordinates = (lat, lng, zoom = 16) => {
    if (mapRef.current && markerRef.current) {
      const pos = { lat: Number(lat), lng: Number(lng) };
      mapRef.current.panTo(pos);
      mapRef.current.setZoom(zoom);
      markerRef.current.setPosition(pos);
    }
  };

  // Load & mount Interactive Google Map + Places Autocomplete + Draggable Marker
  useEffect(() => {
    if (!isOpen) return undefined;

    if (!hasGoogleMapsBrowserKey()) {
      setMapsStatus('unavailable');
      setMapsNotice(
        'Google Maps browser API key (VITE_GOOGLE_MAPS_API_KEY) is not configured yet. Using Manual PIN Code, GPS coordinates, and Saved Addresses fallback.'
      );
      return undefined;
    }

    let cancelled = false;
    setMapsStatus('loading');
    setMapsNotice('');

    loadGoogleMapsApi()
      .then((maps) => {
        if (cancelled || !mapContainerRef.current) return;

        const initialPos = {
          lat: Number.isFinite(Number(formState.latitude)) ? Number(formState.latitude) : DEFAULT_COORDS.lat,
          lng: Number.isFinite(Number(formState.longitude)) ? Number(formState.longitude) : DEFAULT_COORDS.lng,
        };

        const map = new maps.Map(mapContainerRef.current, {
          center: initialPos,
          zoom: 15,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        });

        const marker = new maps.Marker({
          position: initialPos,
          map,
          draggable: true,
          title: 'Drag to your exact delivery location',
          animation: maps.Animation.DROP,
        });

        const geocoder = new maps.Geocoder();
        mapRef.current = map;
        markerRef.current = marker;
        geocoderRef.current = geocoder;

        marker.addListener('dragend', () => {
          const pos = marker.getPosition();
          if (pos) {
            setError('');
            reverseGeocodeCoordinates(pos.lat(), pos.lng());
          }
        });

        map.addListener('click', (ev) => {
          if (ev.latLng) {
            setError('');
            marker.setPosition(ev.latLng);
            map.panTo(ev.latLng);
            reverseGeocodeCoordinates(ev.latLng.lat(), ev.latLng.lng());
          }
        });

        if (searchInputRef.current) {
          const autocomplete = new maps.places.Autocomplete(searchInputRef.current, {
            componentRestrictions: { country: 'in' },
            fields: ['address_components', 'formatted_address', 'geometry', 'name'],
          });
          autocomplete.addListener('place_changed', () => {
            const place = autocomplete.getPlace();
            const parsed = extractAddressFromGooglePlace(place);
            if (!parsed) return;
            setError('');
            applyGeocodedDetails(parsed);
            if (parsed.latitude !== null && parsed.longitude !== null) {
              panMapToCoordinates(parsed.latitude, parsed.longitude, 16);
            }
          });
        }

        setMapsStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setMapsStatus('unavailable');
        setMapsNotice(
          `${err.message} You can still use Browser GPS coordinates, Saved Addresses, or enter your 6-digit PIN code manually below.`
        );
      });

    return () => {
      cancelled = true;
      if (window.google?.maps?.event) {
        if (markerRef.current) window.google.maps.event.clearInstanceListeners(markerRef.current);
        if (mapRef.current) window.google.maps.event.clearInstanceListeners(mapRef.current);
      }
      mapRef.current = null;
      markerRef.current = null;
      geocoderRef.current = null;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUseCurrentLocation = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        panMapToCoordinates(lat, lng, 16);
        await reverseGeocodeCoordinates(lat, lng);
        setGpsLoading(false);
      },
      (geoErr) => {
        setGpsLoading(false);
        setError(
          geoErr.code === 1
            ? 'Location permission was denied. Please allow browser GPS access or enter your PIN code manually.'
            : 'Unable to detect your GPS location right now. Please search or enter your PIN code.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSelectSavedAddress = (addr) => {
    setError('');
    const nextLat = addr.latitude ?? formState.latitude;
    const nextLng = addr.longitude ?? formState.longitude;
    setFormState({
      formattedAddress:
        addr.formattedAddress ||
        [addr.addressLine1, addr.addressLine2, addr.area, addr.city, addr.state, addr.pincode]
          .filter(Boolean)
          .join(', '),
      addressLine1: addr.addressLine1 || '',
      area: addr.area || addr.city || '',
      city: addr.city || '',
      state: addr.state || 'Maharashtra',
      pincode: addr.pincode || '',
      latitude: nextLat,
      longitude: nextLng,
      label: addr.label || 'Home',
    });
    if (addr.latitude && addr.longitude) {
      panMapToCoordinates(addr.latitude, addr.longitude, 16);
    }
  };

  const handleManualPinSearch = async () => {
    const cleanPin = String(formState.pincode || '').trim();
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    setError('');
    if (geocoderRef.current) {
      try {
        const res = await new Promise((resolve, reject) => {
          geocoderRef.current.geocode({ address: `${cleanPin}, India` }, (results, status) => {
            if (status === 'OK' && results && results[0]) resolve(results[0]);
            else reject(new Error(status));
          });
        });
        const parsed = extractAddressFromGooglePlace(res);
        applyGeocodedDetails({ ...parsed, pincode: cleanPin });
        if (parsed?.latitude && parsed?.longitude) {
          panMapToCoordinates(parsed.latitude, parsed.longitude, 13);
        }
      } catch {
        // Check-pincode effect still validates availability cleanly
      }
    }
  };

  const handleConfirmLocation = async (e) => {
    e.preventDefault();
    setError('');

    const cleanPin = String(formState.pincode || '').trim();
    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setError('Please select or enter a valid 6-digit delivery PIN code.');
      return;
    }

    if (pinStatus && !pinStatus.serviceable) {
      setError(pinStatus.message || 'Delivery is not available for this PIN code.');
      return;
    }

    const cleanCity = String(formState.city || '').trim() || 'Jalgaon';
    const cleanState = String(formState.state || '').trim() || 'Maharashtra';
    const cleanArea = String(formState.area || '').trim();
    const cleanAddr1 = String(formState.addressLine1 || formState.formattedAddress || `${cleanArea || cleanCity}`).trim();
    const cleanFormatted =
      String(formState.formattedAddress || '').trim() ||
      [cleanAddr1, cleanCity, cleanState, cleanPin].filter(Boolean).join(', ');

    if (user && saveToAccount) {
      setSavingAddress(true);
      try {
        const saveRes = await fetch('/api/auth/addresses', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            label: formState.label || 'Home',
            fullName: user.fullName || user.username,
            phone: savePhone.trim() || user.phone || '',
            addressLine1: cleanAddr1,
            area: cleanArea,
            city: cleanCity,
            state: cleanState,
            pincode: cleanPin,
            formattedAddress: cleanFormatted,
            latitude: formState.latitude,
            longitude: formState.longitude,
            isDefault: true,
          }),
        });
        const saveData = await saveRes.json();
        if (!saveRes.ok || !saveData.success) {
          setError(saveData.message || 'Could not save address to your account.');
          setSavingAddress(false);
          return;
        }
      } catch {
        setError('Network error while saving address.');
        setSavingAddress(false);
        return;
      } finally {
        setSavingAddress(false);
      }
    }

    setDeliveryLocation({
      formattedAddress: cleanFormatted,
      addressLine1: cleanAddr1,
      area: cleanArea,
      city: cleanCity,
      state: cleanState,
      pincode: cleanPin,
      latitude: formState.latitude,
      longitude: formState.longitude,
      label: formState.label || 'Home',
      deliveryAvailable: true,
      estimatedDelivery: pinStatus?.estimatedDeliveryText || 'Fast Express Delivery Available',
      codAvailable: pinStatus?.codAvailable !== false,
    });

    onClose();
  };

  return (
    <div
      className="vb-drawer-backdrop vb-gmap-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Choose your delivery location"
      onClick={onClose}
    >
      <div className="vb-gmap-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="vb-location-header">
          <div className="vb-gmap-title-wrap">
            <MapPin size={19} className="vb-gmap-pin-accent" />
            <div>
              <h3>Choose Your Delivery Location</h3>
              <p>Pin your exact address on Google Maps or pick a saved address</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close location modal">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleConfirmLocation} className="vb-gmap-body">
          <div className="vb-gmap-grid">
            {/* Left Column: Search, Current GPS, Interactive Google Map */}
            <div className="vb-gmap-left">
              <div className="vb-gmap-search-bar">
                <div className="vb-gmap-search-input-wrap">
                  <Search size={16} className="vb-gmap-search-icon" />
                  <input
                    ref={searchInputRef}
                    id="vb-gmap-search-input"
                    type="text"
                    placeholder="Search area, street, landmark, or city..."
                    autoComplete="off"
                  />
                </div>
                <button
                  type="button"
                  className="vb-gmap-gps-btn"
                  onClick={handleUseCurrentLocation}
                  disabled={gpsLoading}
                >
                  {gpsLoading ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Crosshair size={15} />
                  )}
                  <span>{gpsLoading ? 'Locating...' : 'Current Location'}</span>
                </button>
              </div>

              {mapsNotice && (
                <div className="vb-gmap-notice" role="status">
                  <AlertCircle size={15} />
                  <span>{mapsNotice}</span>
                </div>
              )}

              <div className="vb-gmap-canvas-shell">
                {mapsStatus === 'loading' && (
                  <div className="vb-gmap-loading-overlay">
                    <Loader2 size={24} className="animate-spin" />
                    <span>Loading interactive Google Map...</span>
                  </div>
                )}

                {mapsStatus === 'unavailable' ? (
                  <div className="vb-gmap-fallback-box">
                    <Navigation size={28} className="vb-gmap-pin-accent" />
                    <h4>Manual PIN Code &amp; GPS Location Fallback</h4>
                    <p>
                      Enter your 6-digit Indian PIN code and address on the right, or tap{' '}
                      <strong>Current Location</strong> above to detect GPS coordinates.
                    </p>
                    {Number.isFinite(Number(formState.latitude)) &&
                      Number.isFinite(Number(formState.longitude)) && (
                        <span className="vb-gmap-coords-pill">
                          GPS: {Number(formState.latitude).toFixed(4)},{' '}
                          {Number(formState.longitude).toFixed(4)}
                        </span>
                      )}
                  </div>
                ) : (
                  <div ref={mapContainerRef} className="vb-gmap-canvas" />
                )}
              </div>

              <div className="vb-gmap-coords-row">
                <span>
                  {mapsStatus === 'ready'
                    ? 'Tip: Drag the red pin or click anywhere on the map for pinpoint accuracy.'
                    : 'PIN code & delivery speed check runs automatically.'}
                </span>
                {Number.isFinite(Number(formState.latitude)) &&
                  Number.isFinite(Number(formState.longitude)) && (
                    <code>
                      {Number(formState.latitude).toFixed(5)}, {Number(formState.longitude).toFixed(5)}
                    </code>
                  )}
              </div>
            </div>

            {/* Right Column: Resolved Address Fields, PIN Check, Saved Addresses */}
            <div className="vb-gmap-right">
              {user && (
                <div className="vb-gmap-saved-section">
                  <div className="vb-gmap-section-head">
                    <strong>
                      <Bookmark size={14} /> Saved Addresses
                    </strong>
                    <button
                      type="button"
                      className="vb-gmap-manage-link"
                      onClick={() => {
                        onClose();
                        setActivePage('addresses');
                      }}
                    >
                      Manage
                    </button>
                  </div>
                  {addressesLoading ? (
                    <p className="vb-gmap-muted-sm">Loading saved addresses...</p>
                  ) : savedAddresses.length === 0 ? (
                    <p className="vb-gmap-muted-sm">
                      No saved addresses yet. Check &quot;Save to My Account&quot; below to add one!
                    </p>
                  ) : (
                    <div className="vb-gmap-saved-list">
                      {savedAddresses.slice(0, 4).map((addr) => (
                        <button
                          key={addr.id}
                          type="button"
                          className={`vb-gmap-saved-chip ${
                            formState.pincode === addr.pincode &&
                            formState.city === addr.city
                              ? 'is-selected'
                              : ''
                          }`}
                          onClick={() => handleSelectSavedAddress(addr)}
                        >
                          <span className="vb-addr-label-badge">{addr.label || 'Home'}</span>
                          <span className="vb-gmap-saved-summary">
                            {addr.area || addr.addressLine1}, {addr.city} - {addr.pincode}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="vb-gmap-fields">
                <label>
                  Complete Address
                  <input
                    type="text"
                    value={formState.formattedAddress}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        formattedAddress: e.target.value,
                        addressLine1: e.target.value,
                      }))
                    }
                    placeholder="House / Street / Area / Landmark"
                    required
                  />
                </label>

                <div className="vb-gmap-two-col">
                  <label>
                    Area / Locality
                    <input
                      type="text"
                      value={formState.area}
                      onChange={(e) => setFormState((p) => ({ ...p, area: e.target.value }))}
                      placeholder="e.g. Navi Peth"
                    />
                  </label>

                  <label>
                    City *
                    <input
                      type="text"
                      value={formState.city}
                      onChange={(e) => setFormState((p) => ({ ...p, city: e.target.value }))}
                      placeholder="Jalgaon"
                      required
                    />
                  </label>
                </div>

                <div className="vb-gmap-two-col">
                  <label>
                    State *
                    <input
                      type="text"
                      value={formState.state}
                      onChange={(e) => setFormState((p) => ({ ...p, state: e.target.value }))}
                      placeholder="Maharashtra"
                      required
                    />
                  </label>

                  <label>
                    PIN Code *
                    <div className="vb-gmap-pin-input-row">
                      <input
                        id="vb-gmap-pincode-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={formState.pincode}
                        onChange={(e) =>
                          setFormState((p) => ({
                            ...p,
                            pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                          }))
                        }
                        placeholder="425001"
                        required
                      />
                      <button
                        type="button"
                        className="vb-gmap-pin-check-btn"
                        onClick={handleManualPinSearch}
                        title="Check PIN Code"
                      >
                        Check
                      </button>
                    </div>
                  </label>
                </div>
              </div>

              {/* Automatic PIN Serviceability Banner */}
              {pinChecking ? (
                <div className="vb-gmap-delivery-pill is-checking">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Validating delivery availability...</span>
                </div>
              ) : pinStatus ? (
                <div
                  className={`vb-gmap-delivery-pill ${
                    pinStatus.serviceable ? 'is-ok' : 'is-bad'
                  }`}
                >
                  {pinStatus.serviceable ? (
                    <Truck size={16} />
                  ) : (
                    <AlertCircle size={16} />
                  )}
                  <div>
                    <strong>{pinStatus.serviceable ? pinStatus.estimatedDeliveryText : 'Not Serviceable'}</strong>
                    <span>{pinStatus.message}</span>
                  </div>
                </div>
              ) : null}

              {/* Save to Supabase Account Section for Logged-in Users */}
              {user ? (
                <div className="vb-gmap-save-account-box">
                  <label className="vb-gmap-save-toggle">
                    <input
                      type="checkbox"
                      checked={saveToAccount}
                      onChange={(e) => setSaveToAccount(e.target.checked)}
                    />
                    <span>Save this address to my VibeBazzar account</span>
                  </label>

                  {saveToAccount && (
                    <div className="vb-gmap-save-extra">
                      <div className="vb-gmap-label-pills">
                        {[
                          { key: 'Home', Icon: Home },
                          { key: 'Office', Icon: Briefcase },
                          { key: 'Other', Icon: Sparkles },
                        ].map(({ key, Icon }) => (
                          <button
                            key={key}
                            type="button"
                            className={`vb-gmap-label-pill ${
                              formState.label === key ? 'is-active' : ''
                            }`}
                            onClick={() => setFormState((p) => ({ ...p, label: key }))}
                          >
                            <Icon size={13} />
                            <span>{key}</span>
                          </button>
                        ))}
                      </div>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={14}
                        value={savePhone}
                        onChange={(e) => setSavePhone(e.target.value)}
                        placeholder="Delivery mobile number (optional)"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <p className="vb-gmap-muted-sm">
                  <button
                    type="button"
                    className="vb-gmap-inline-link"
                    onClick={() => {
                      onClose();
                      setActivePage('login');
                    }}
                  >
                    Sign in
                  </button>{' '}
                  to save Home, Office, or Other delivery addresses.
                </p>
              )}

              {error && (
                <div className="vb-auth-alert vb-auth-alert--error" role="alert">
                  <AlertCircle size={15} />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="vb-gmap-confirm-btn"
                disabled={savingAddress}
              >
                {savingAddress ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    <span>Saving Address...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={17} />
                    <span>{saveToAccount && user ? 'Save & Deliver Here' : 'Confirm Delivery Location'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
