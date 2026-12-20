import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, isUsingMongo, type UserRecord } from '../config/database.ts';
import {
  deleteCloudinaryByPrefix,
  deleteFromCloudinary,
  extractCloudinaryPublicIdFromUrl,
  extractCloudinaryUrlsFromText,
  isCloudinaryConfigured,
  isTrustedCloudinaryUrl,
  uploadBufferToCloudinary,
} from '../config/cloudinary.ts';
import { aiStore } from '../ai/services/aiStore.js';
import {
  type AuthenticatedRequest,
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
} from '../middleware/auth.ts';
import { resolveSafeUploadPath } from '../utils/sanitize.ts';

const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters')
      .max(32, 'Username must be 32 characters or fewer')
      .regex(/^[a-zA-Z0-9._-]+$/, 'Username can only contain letters, numbers, dots, underscores, and hyphens'),
    email: z
      .string()
      .trim()
      .email('Please enter a valid email address')
      .optional()
      .or(z.literal('')),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(32, 'Username must be 32 characters or fewer')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username can only contain letters, numbers, dots, underscores, and hyphens')
    .optional(),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address')
    .optional()
    .or(z.literal('')),
  theme: z.enum(['light', 'dark']).optional(),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: 'New passwords do not match',
    path: ['confirmNewPassword'],
  });

function serializeUser(user: UserRecord) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    avatar: user.avatar,
    theme: user.theme,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function register(req: Request, res: Response) {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    }
    const { username, email, password } = parsed.data;
    const existing = await db.users.findByUsername(username);
    if (existing) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await db.users.create({
      username,
      email: email || '',
      passwordHash,
    });
    const token = signAuthToken(user.id);
    setAuthCookie(req, res, token);
    return res.status(201).json({ user: serializeUser(user), token });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Unable to create account right now.' });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
    }
    const { username, password } = parsed.data;
    const user = await db.users.findByUsername(username);
    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const token = signAuthToken(user.id);
    setAuthCookie(req, res, token);
    return res.json({ user: serializeUser(user), token });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
}

export function logout(req: Request, res: Response) {
  clearAuthCookie(req, res);
  return res.json({ message: 'Signed out successfully.' });
}

export function getMe(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  return res.json({ user: serializeUser(req.user) });
}

export async function updateProfile(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
    }

    const patch: Partial<UserRecord> = {};
    if (parsed.data.username && parsed.data.username.toLowerCase() !== req.user.usernameLower) {
      const existing = await db.users.findByUsername(parsed.data.username);
      if (existing && existing.id !== req.user.id) {
        return res.status(409).json({ error: 'That username is already taken.' });
      }
      patch.username = parsed.data.username;
    } else if (parsed.data.username) {
      patch.username = parsed.data.username;
    }

    if (parsed.data.email !== undefined) {
      patch.email = parsed.data.email;
    }
    if (parsed.data.theme !== undefined) {
      patch.theme = parsed.data.theme;
    }

    const updated = await db.users.updateById(req.user.id, patch);
    if (!updated) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
}

export async function changePassword(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input' });
    }
    const valid = await bcrypt.compare(parsed.data.currentPassword, req.user.passwordHash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await db.users.updateById(req.user.id, { passwordHash });
    return res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Failed to update password.' });
  }
}

export async function uploadAvatar(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Please select an image file.' });
    }

    const previousAvatarUrl = req.user.avatar;
    const previousAvatarPublicId = req.user.avatarPublicId;

    let avatarUrl = '';
    let avatarPublicId = '';

    if (isCloudinaryConfigured()) {
      const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
        folder: `notespace/avatars/${req.user.id}`,
        resourceType: 'image',
      });
      avatarUrl = uploaded.secureUrl;
      avatarPublicId = uploaded.publicId;
    } else {
      const ext = path.extname(req.file.originalname).toLowerCase();
      const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
      const fileName = `avatar_${crypto.randomBytes(12).toString('hex')}${safeExt}`;
      const safePath = resolveSafeUploadPath('avatars', fileName);
      if (!safePath) return res.status(500).json({ error: 'Invalid upload destination.' });
      fs.writeFileSync(safePath, req.file.buffer);
      avatarUrl = `/api/auth/avatar/${encodeURIComponent(fileName)}`;
    }

    const updated = await db.users.updateById(req.user.id, {
      avatar: avatarUrl,
      avatarPublicId,
    });
    if (!updated) return res.status(404).json({ error: 'User not found.' });

    // Remove previous avatar from Cloudinary or local disk after new avatar is saved
    if (previousAvatarPublicId && previousAvatarPublicId !== avatarPublicId) {
      await deleteFromCloudinary(previousAvatarPublicId, 'image');
    } else if (previousAvatarUrl && previousAvatarUrl.startsWith('/api/auth/avatar/')) {
      const oldName = previousAvatarUrl.split('/').pop();
      if (oldName) {
        const oldPath = resolveSafeUploadPath('avatars', oldName);
        if (oldPath && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    }

    return res.json({ user: serializeUser(updated) });
  } catch (err) {
    console.error('Avatar upload error:', err);
    return res.status(500).json({ error: 'Failed to upload avatar.' });
  }
}

export function serveAvatar(req: Request, res: Response) {
  const fileName = String(req.params.fileName || '');
  const safePath = resolveSafeUploadPath('avatars', fileName);
  if (!safePath || !fs.existsSync(safePath)) {
    return res.status(404).json({ error: 'Avatar not found.' });
  }
  return res.sendFile(safePath);
}

function extractLocalImageFileNamesFromText(text: string | undefined): string[] {
  if (!text || typeof text !== 'string') return [];
  const names: string[] = [];
  const regex = /\/api\/notes\/images\/([^\s"'<>()?&#]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    try {
      names.push(decodeURIComponent(match[1]));
    } catch {
      names.push(match[1]);
    }
  }
  return names;
}

function addCloudinaryAsset(
  assets: Map<string, { publicId: string; resourceType: 'raw' | 'image' }>,
  publicId: string | undefined,
  resourceType: 'raw' | 'image'
) {
  const cleanId = (publicId || '').trim();
  if (!cleanId) return;
  assets.set(`${resourceType}:${cleanId}`, { publicId: cleanId, resourceType });
}

function addCloudinaryAssetFromUrl(
  assets: Map<string, { publicId: string; resourceType: 'raw' | 'image' }>,
  rawUrl: string | undefined
) {
  const extracted = extractCloudinaryPublicIdFromUrl(rawUrl);
  if (extracted) {
    addCloudinaryAsset(assets, extracted.publicId, extracted.resourceType);
  }
}

function safeUnlinkLocalFile(subdir: 'pdfs' | 'avatars' | 'note-images', rawFileName: string) {
  try {
    const safePath = resolveSafeUploadPath(subdir, rawFileName);
    if (safePath && fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  } catch (err) {
    console.warn(`Local file cleanup warning (${subdir}/${rawFileName}):`, (err as Error).message);
  }
}

export async function deleteAccount(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      return res.status(400).json({ error: 'Please confirm your password to delete your account.' });
    }
    const valid = await bcrypt.compare(password, req.user.passwordHash);
    if (!valid) {
      return res.status(400).json({ error: 'Incorrect password.' });
    }

    const userId = req.user.id;

    // Delete all user-owned PDFs, note snapshots, note images, and avatar from Cloudinary and local disk
    const [userPdfs, userNotes] = await Promise.all([
      db.pdfs.listByUser(userId),
      db.notes.listByUser(userId),
    ]);

    const cloudinaryAssets = new Map<string, { publicId: string; resourceType: 'raw' | 'image' }>();
    const localPdfFiles = new Set<string>();
    const localNoteImageFiles = new Set<string>();
    const localAvatarFiles = new Set<string>();

    for (const pdf of userPdfs) {
      const extracted = extractCloudinaryPublicIdFromUrl(pdf.fileUrl);
      if (pdf.cloudinaryPublicId) {
        addCloudinaryAsset(cloudinaryAssets, pdf.cloudinaryPublicId, extracted?.resourceType || 'raw');
      }
      if (extracted) {
        addCloudinaryAsset(cloudinaryAssets, extracted.publicId, extracted.resourceType);
      }
      if (
        pdf.storageProvider !== 'cloudinary' &&
        !isTrustedCloudinaryUrl(pdf.fileUrl) &&
        pdf.fileUrl
      ) {
        localPdfFiles.add(pdf.fileUrl);
      }
    }

    for (const note of userNotes) {
      if (note.cloudinaryPublicId) {
        addCloudinaryAsset(cloudinaryAssets, note.cloudinaryPublicId, 'raw');
      }
      addCloudinaryAssetFromUrl(cloudinaryAssets, note.cloudinaryNoteUrl);

      const pages = Array.isArray(note.pages) ? note.pages : [];
      for (const page of pages) {
        if (page.backgroundImage) {
          addCloudinaryAssetFromUrl(cloudinaryAssets, page.backgroundImage);
          for (const fileName of extractLocalImageFileNamesFromText(page.backgroundImage)) {
            localNoteImageFiles.add(fileName);
          }
        }
        if (Array.isArray(page.images)) {
          for (const img of page.images) {
            if (!img?.src) continue;
            addCloudinaryAssetFromUrl(cloudinaryAssets, img.src);
            for (const fileName of extractLocalImageFileNamesFromText(img.src)) {
              localNoteImageFiles.add(fileName);
            }
          }
        }
        if (page.htmlContent) {
          for (const url of extractCloudinaryUrlsFromText(page.htmlContent)) {
            addCloudinaryAssetFromUrl(cloudinaryAssets, url);
          }
          for (const fileName of extractLocalImageFileNamesFromText(page.htmlContent)) {
            localNoteImageFiles.add(fileName);
          }
        }
      }
    }

    if (req.user.avatarPublicId) {
      addCloudinaryAsset(cloudinaryAssets, req.user.avatarPublicId, 'image');
    }
    if (req.user.avatar) {
      addCloudinaryAssetFromUrl(cloudinaryAssets, req.user.avatar);
      if (req.user.avatar.startsWith('/api/auth/avatar/')) {
        const rawAvatarName = req.user.avatar.split('/').pop();
        if (rawAvatarName) {
          try {
            localAvatarFiles.add(decodeURIComponent(rawAvatarName));
          } catch {
            localAvatarFiles.add(rawAvatarName);
          }
        }
      }
    }

    let cloudinaryFailures = 0;
    if (isCloudinaryConfigured()) {
      const assetTasks = Array.from(cloudinaryAssets.values()).map(async (asset) => {
        const ok = await deleteFromCloudinary(asset.publicId, asset.resourceType);
        if (!ok) cloudinaryFailures += 1;
      });
      await Promise.allSettled(assetTasks);

      // Purge user-scoped folders as a safety net to catch orphaned/deleted assets
      if (/^[a-zA-Z0-9_-]+$/.test(userId)) {
        const userFolders = [
          `notespace/pdfs/${userId}`,
          `notespace/notes/${userId}`,
          `notespace/note-images/${userId}`,
          `notespace/avatars/${userId}`,
        ];
        const prefixResults = await Promise.allSettled(
          userFolders.map((folder) => deleteCloudinaryByPrefix(folder))
        );
        for (const result of prefixResults) {
          if (result.status === 'fulfilled' && !result.value.ok) {
            cloudinaryFailures += result.value.errors.length || 1;
          } else if (result.status === 'rejected') {
            cloudinaryFailures += 1;
          }
        }
      }
    }

    for (const fileName of localPdfFiles) {
      safeUnlinkLocalFile('pdfs', fileName);
    }
    for (const fileName of localNoteImageFiles) {
      safeUnlinkLocalFile('note-images', fileName);
    }
    for (const fileName of localAvatarFiles) {
      safeUnlinkLocalFile('avatars', fileName);
    }

    await db.users.deleteById(userId);
    if (!isUsingMongo()) {
      await aiStore.deleteAllForUser(userId);
    }
    clearAuthCookie(req, res);

    if (cloudinaryFailures > 0) {
      console.warn(
        `Account ${userId} deleted with ${cloudinaryFailures} Cloudinary cleanup warning(s).`
      );
      return res.json({
        message: 'Account deleted permanently. Some cloud files may require manual cleanup.',
        cloudinaryCleanupPartial: true,
      });
    }

    return res.json({ message: 'Account deleted permanently.' });
  } catch (err) {
    console.error('Delete account error:', err);
    return res.status(500).json({ error: 'Failed to delete account.' });
  }
}
