import express from 'express';
import { optionalAuth } from '../middlewares/authMiddleware.js';
import {
  assistantRateLimiter,
  chatWithAssistant,
  compareAssistantProducts,
  getAssistantStatus
} from '../controllers/assistantController.js';

const router = express.Router();

router.get('/status', optionalAuth, getAssistantStatus);
router.post('/chat', optionalAuth, assistantRateLimiter, chatWithAssistant);
router.post('/compare', assistantRateLimiter, compareAssistantProducts);

export default router;
