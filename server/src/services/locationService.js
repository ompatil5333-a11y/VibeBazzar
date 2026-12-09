const POSTAL_ZONES = {
  '1': { region: 'Delhi / NCR, Haryana, Punjab & North India', stateHint: 'Delhi / North India', expressPrefixes: ['110', '121', '122', '160'] },
  '2': { region: 'Uttar Pradesh & Uttarakhand', stateHint: 'Uttar Pradesh', expressPrefixes: ['201', '226'] },
  '3': { region: 'Rajasthan & Gujarat', stateHint: 'Gujarat / Rajasthan', expressPrefixes: ['302', '380', '395'] },
  '4': { region: 'Maharashtra, Goa & Madhya Pradesh', stateHint: 'Maharashtra', expressPrefixes: ['400', '411', '425', '440', '452'] },
  '5': { region: 'Telangana, Andhra Pradesh & Karnataka', stateHint: 'Karnataka / Telangana', expressPrefixes: ['500', '560'] },
  '6': { region: 'Tamil Nadu, Kerala & Puducherry', stateHint: 'Tamil Nadu / Kerala', expressPrefixes: ['600', '641', '682'] },
  '7': { region: 'West Bengal, Odisha & North East India', stateHint: 'West Bengal / Odisha', expressPrefixes: ['700', '751'] },
  '8': { region: 'Bihar & Jharkhand', stateHint: 'Bihar / Jharkhand', expressPrefixes: ['800', '834'] },
  '9': { region: 'Army Postal Service (Special Zone)', stateHint: 'APS', expressPrefixes: [] }
};

/**
 * Validates an Indian 6-digit PIN code and computes realistic serviceability,
 * Cash-on-Delivery eligibility, and delivery window.
 */
export const validatePincodeDelivery = (rawPincode) => {
  const cleanPin = String(rawPincode || '').trim();
  if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
    return {
      valid: false,
      serviceable: false,
      pincode: cleanPin,
      region: '',
      expressEligible: false,
      codAvailable: false,
      estimatedDays: null,
      estimatedDeliveryText: '',
      message: 'Please enter a valid 6-digit Indian PIN code (e.g. 425001, 400001, 560001).'
    };
  }

  const firstDigit = cleanPin[0];
  const prefix3 = cleanPin.slice(0, 3);
  const zoneInfo = POSTAL_ZONES[firstDigit] || POSTAL_ZONES['4'];

  // APS / Remote island prefixes may take standard courier window
  const isRemoteZone = firstDigit === '9' || ['744', '790', '791', '792', '793', '794', '795', '796', '797', '798', '799', '682'].includes(prefix3);
  const isLocalHub = prefix3 === '425'; // Jalgaon regional hub
  const isExpressMetro = isLocalHub || zoneInfo.expressPrefixes.includes(prefix3);

  const estimatedDays = isLocalHub ? 1 : isExpressMetro ? 2 : isRemoteZone ? 5 : 3;
  const targetDate = new Date(Date.now() + estimatedDays * 86400 * 1000);
  const formattedDay = targetDate.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });

  const estimatedDeliveryText = isLocalHub
    ? `Express Delivery by Tomorrow (${formattedDay})`
    : `Estimated Delivery by ${formattedDay} (${estimatedDays} days)`;

  return {
    valid: true,
    serviceable: true,
    pincode: cleanPin,
    region: zoneInfo.region,
    stateHint: zoneInfo.stateHint,
    expressEligible: isExpressMetro,
    codAvailable: firstDigit !== '9',
    estimatedDays,
    estimatedDeliveryText,
    message: isExpressMetro
      ? `Great! Express & Cash on Delivery available for PIN ${cleanPin}.`
      : `Delivery available for PIN ${cleanPin} (${zoneInfo.region}).`
  };
};

/**
 * Extracts normalized delivery fields from a Google Maps Geocoder result object.
 */
export const extractGoogleAddressComponents = (result) => {
  if (!result || !Array.isArray(result.address_components)) {
    return null;
  }

  const comps = result.address_components;
  const pick = (types) => {
    const found = comps.find((c) => types.some((t) => c.types?.includes(t)));
    return found ? found.long_name : '';
  };

  const streetNum = pick(['street_number']);
  const route = pick(['route']);
  const subpremise = pick(['subpremise', 'premise']);
  const sublocality =
    pick(['sublocality_level_1', 'sublocality_level_2', 'sublocality', 'neighborhood']) ||
    pick(['administrative_area_level_3']);
  const city =
    pick(['locality']) ||
    pick(['administrative_area_level_2']) ||
    sublocality;
  const state = pick(['administrative_area_level_1']);
  const pincode = pick(['postal_code']).replace(/\D/g, '').slice(0, 6);

  const lineParts = [subpremise, streetNum, route, sublocality].filter(Boolean);
  const formattedAddress = result.formatted_address || [lineParts.join(', '), city, state, pincode].filter(Boolean).join(', ');

  const loc = result.geometry?.location;
  const latitude = typeof loc?.lat === 'function' ? loc.lat() : Number(loc?.lat);
  const longitude = typeof loc?.lng === 'function' ? loc.lng() : Number(loc?.lng);

  return {
    formattedAddress,
    addressLine1: lineParts.join(', ') || formattedAddress,
    area: sublocality || city,
    city,
    state,
    pincode,
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null
  };
};

/**
 * Optional server-side Google Geocoding API proxy using restricted server API key (`GOOGLE_MAPS_SERVER_API_KEY`).
 * Never exposes the server key to the frontend.
 */
export const geocodeWithServerKey = async ({ lat, lng, address, pincode }) => {
  const serverKey = (process.env.GOOGLE_MAPS_SERVER_API_KEY || '').trim();
  if (!serverKey || serverKey.includes('your-server-restricted')) {
    return { ok: false, status: 503, code: 'SERVER_GEOCODE_UNCONFIGURED', message: 'Server geocoding key is not configured.' };
  }

  const params = new URLSearchParams({ key: serverKey, region: 'in' });
  if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    params.set('latlng', `${Number(lat)},${Number(lng)}`);
  } else if (pincode && /^\d{6}$/.test(String(pincode).trim())) {
    params.set('address', `${String(pincode).trim()}, India`);
  } else if (address && String(address).trim()) {
    params.set('address', String(address).trim());
  } else {
    return { ok: false, status: 400, code: 'INVALID_GEOCODE_QUERY', message: 'Provide coordinates, address, or PIN code.' };
  }

  try {
    const resp = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`);
    const data = await resp.json();
    if (data.status !== 'OK' || !Array.isArray(data.results) || data.results.length === 0) {
      return {
        ok: false,
        status: 404,
        code: data.status || 'ZERO_RESULTS',
        message: data.error_message || 'No matching location found from Google Geocoding.'
      };
    }

    const parsed = extractGoogleAddressComponents(data.results[0]);
    const delivery = validatePincodeDelivery(parsed?.pincode || pincode);
    return {
      ok: true,
      location: {
        ...parsed,
        deliveryAvailable: delivery.serviceable,
        expressEligible: delivery.expressEligible,
        codAvailable: delivery.codAvailable,
        estimatedDelivery: delivery.estimatedDeliveryText,
        deliveryMessage: delivery.message
      }
    };
  } catch (err) {
    return {
      ok: false,
      status: 503,
      code: 'GEOCODE_NETWORK_ERROR',
      message: `Google Geocoding lookup failed: ${err.message}`
    };
  }
};
