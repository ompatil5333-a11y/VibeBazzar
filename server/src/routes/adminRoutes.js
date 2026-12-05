import express from 'express';
import { executeAdminQuery, getAdminStats } from '../controllers/adminController.js';
import { verifyToken, requireAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

// All Admin endpoints require verified JWT with admin role
router.use(verifyToken, requireAdmin);

router.post('/query', executeAdminQuery);
router.get('/stats', getAdminStats);

export default router;
