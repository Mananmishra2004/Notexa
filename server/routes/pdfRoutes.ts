import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  uploadPdfs,
  listPdfs,
  getPdfMeta,
  streamPdfFile,
  updatePdf,
  deletePdfPermanently,
  exportAnnotatedPdf,
} from '../controllers/pdfController.ts';
import {
  getPdfAnnotations,
  savePdfAnnotations,
  getPdfBookmarks,
  createPdfBookmark,
  deletePdfBookmark,
} from '../controllers/annotationController.ts';

const uploadPdfMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxPdfBytes, files: 10 },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files (.pdf) are allowed.'));
    }
  },
});

const router = Router();
router.use(requireAuth);

router.get('/', listPdfs);
router.post('/upload', uploadPdfMiddleware.array('pdfs', 10), uploadPdfs);
router.get('/:id', getPdfMeta);
router.get('/:id/file', streamPdfFile);
router.get('/:id/export', exportAnnotatedPdf);
router.patch('/:id', updatePdf);
router.delete('/:id', deletePdfPermanently);

router.get('/:id/annotations', getPdfAnnotations);
router.put('/:id/annotations', savePdfAnnotations);

router.get('/:id/bookmarks', getPdfBookmarks);
router.post('/:id/bookmarks', createPdfBookmark);
router.delete('/bookmarks/:bookmarkId', deletePdfBookmark);

export default router;
