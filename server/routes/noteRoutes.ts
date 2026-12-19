import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  listNotes,
  createNote,
  getNote,
  updateNote,
  duplicateNote,
  deleteNotePermanently,
  uploadNoteImage,
  serveNoteImage,
} from '../controllers/noteController.ts';

const uploadNoteImageMiddleware = multer({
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

router.get('/images/:fileName', serveNoteImage);

router.use(requireAuth);
router.get('/', listNotes);
router.post('/', createNote);
router.post('/images', uploadNoteImageMiddleware.single('image'), uploadNoteImage);
router.get('/:id', getNote);
router.patch('/:id', updateNote);
router.post('/:id/duplicate', duplicateNote);
router.delete('/:id', deleteNotePermanently);

export default router;
