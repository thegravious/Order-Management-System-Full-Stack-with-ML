import express from 'express';
import {
  createUser,
  getBootstrapStatus,
  getMe,
  listUsers,
  login,
  setupInitialAdmin,
  updateUser,
} from '../controllers/authController.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/bootstrap-status', getBootstrapStatus);
router.post('/setup-admin', setupInitialAdmin);
router.post('/login', login);
router.get('/me', requireAuth, getMe);

router.get('/users', requireAuth, requireAdmin, listUsers);
router.post('/users', requireAuth, requireAdmin, createUser);
router.patch('/users/:id', requireAuth, requireAdmin, updateUser);

export default router;