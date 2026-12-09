import express from 'express';
import { validatePincodeDelivery, geocodeWithServerKey } from '../services/locationService.js';

const router = express.Router();

// GET /api/location/check-pincode/:pincode
router.get('/check-pincode/:pincode', async (req, res) => {
  const delivery = validatePincodeDelivery(req.params.pincode);
  if (!delivery.valid) {
    return res.status(400).json({
      success: false,
      ...delivery
    });
  }

  // Enrich city/state automatically when server geocoding key is configured
  let enrichedLocation = null;
  if (process.env.GOOGLE_MAPS_SERVER_API_KEY && !process.env.GOOGLE_MAPS_SERVER_API_KEY.includes('your-')) {
    const geo = await geocodeWithServerKey({ pincode: delivery.pincode });
    if (geo.ok) {
      enrichedLocation = geo.location;
    }
  }

  return res.json({
    success: true,
    ...delivery,
    location: enrichedLocation
  });
});

// POST /api/location/geocode
router.post('/geocode', async (req, res) => {
  const { lat, lng, address, pincode } = req.body || {};
  const result = await geocodeWithServerKey({ lat, lng, address, pincode });
  if (!result.ok) {
    return res.status(result.status || 400).json({
      success: false,
      code: result.code,
      message: result.message
    });
  }
  return res.json({
    success: true,
    data: result.location
  });
});

export default router;
