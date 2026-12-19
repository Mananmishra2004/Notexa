import { Router } from 'express';
import { requireAuth } from '../middleware/auth.ts';
import { getDashboardSummary } from '../controllers/dashboardController.ts';

const router = Router();
router.use(requireAuth);
router.get('/summary', getDashboardSummary);

export default router;
