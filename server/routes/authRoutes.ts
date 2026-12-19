import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  register,
  login,
  logout,
  getMe,
  updateProfile,
  changePassword,
  uploadAvatar,
  serveAvatar,
  deleteAccount,
} from '../controllers/authController.ts';

const uploadAvatarMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxImageBytes },
  fileFilter: (_req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPEG, and WebP images are allowed.'));
    }
  },
});

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', requireAuth, getMe);
router.patch('/profile', requireAuth, updateProfile);
router.put('/password', requireAuth, changePassword);
router.post('/avatar', requireAuth, uploadAvatarMiddleware.single('avatar'), uploadAvatar);
router.get('/avatar/:fileName', serveAvatar);
router.delete('/account', requireAuth, deleteAccount);

export default router;
