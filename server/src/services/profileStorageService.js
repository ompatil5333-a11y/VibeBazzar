import crypto from 'crypto';
import { getSupabaseClient } from '../config/supabase.js';

export const PROFILE_BUCKET = 'profile-images';
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

let bucketEnsured = false;
let testHandlers = null;

const isTestRuntime = () =>
  process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

export const setProfileStorageHandlersForTests = (handlers) => {
  if (!isTestRuntime()) {
    throw new Error('Test profile storage handlers may only be set during tests.');
  }
  testHandlers = handlers || null;
};

export const getOwnerFolder = (reqUser) => {
  if (reqUser?.supabaseUid && /^[a-z0-9-]+$/i.test(String(reqUser.supabaseUid))) {
    return String(reqUser.supabaseUid);
  }
  return `user-${Number(reqUser?.id || 0)}`;
};

const hasValidMagicBytes = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
};

export const parseAndValidateProfileImageData = (imageData) => {
  if (typeof imageData !== 'string' || !imageData.trim()) {
    return { valid: false, message: 'Please choose an image file to upload.' };
  }

  const match = imageData.trim().match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    return {
      valid: false,
      message: 'Unsupported image format. Please select a JPG, JPEG, PNG, or WEBP image.'
    };
  }

  const normalizedMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_MIME_TYPES.includes(normalizedMime)) {
    return {
      valid: false,
      message: 'Unsupported image format. Please select a JPG, JPEG, PNG, or WEBP image.'
    };
  }

  const base64Clean = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Clean, 'base64');
  if (!buffer.length) {
    return { valid: false, message: 'Uploaded image file is empty.' };
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    return {
      valid: false,
      message: 'Image exceeds the 5 MB maximum size limit. Please choose a smaller photo.'
    };
  }
  if (!hasValidMagicBytes(buffer, normalizedMime)) {
    return {
      valid: false,
      message: 'Invalid image file signature. Please upload a valid JPG, PNG, or WEBP photo.'
    };
  }

  return {
    valid: true,
    buffer,
    mimeType: normalizedMime,
    ext: MIME_TO_EXT[normalizedMime] || 'jpg'
  };
};

export const ensureProfileImagesBucket = async () => {
  if (bucketEnsured) return true;
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  try {
    const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
    if (listErr) return false;
    const exists = Array.isArray(buckets) && buckets.some((b) => b.name === PROFILE_BUCKET);
    if (!exists) {
      const { error: createErr } = await supabase.storage.createBucket(PROFILE_BUCKET, {
        public: true,
        fileSizeLimit: MAX_AVATAR_BYTES,
        allowedMimeTypes: ALLOWED_MIME_TYPES
      });
      if (createErr && !String(createErr.message || '').toLowerCase().includes('already exists')) {
        console.warn('Supabase Storage createBucket notice:', createErr.message);
        return false;
      }
    }
    bucketEnsured = true;
    return true;
  } catch (err) {
    console.warn('Supabase Storage bucket check error:', err.message);
    return false;
  }
};

export const extractOwnedObjectPath = (publicUrl, ownerFolder) => {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const marker = `/storage/v1/object/public/${PROFILE_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = decodeURIComponent(publicUrl.slice(idx + marker.length).split('?')[0]);
  if (!rawPath.startsWith(`${ownerFolder}/`)) return null;
  return rawPath;
};

export const uploadProfilePhotoToStorage = async ({
  reqUser,
  buffer,
  mimeType,
  ext,
  previousUrl = ''
}) => {
  const folder = getOwnerFolder(reqUser);
  const objectPath = `${folder}/avatar-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;

  if (isTestRuntime() && testHandlers?.upload) {
    return testHandlers.upload({ folder, objectPath, buffer, mimeType, previousUrl });
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      status: 503,
      message: 'Profile photo storage is temporarily unavailable.'
    };
  }

  const ready = await ensureProfileImagesBucket();
  if (!ready) {
    return {
      ok: false,
      status: 503,
      message: 'Could not access profile image storage bucket right now.'
    };
  }

  let upErr = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await supabase.storage
      .from(PROFILE_BUCKET)
      .upload(objectPath, buffer, {
        contentType: mimeType,
        upsert: true,
        cacheControl: '3600'
      });
    upErr = res?.error || null;
    if (!upErr) break;
    const msg = String(upErr.message || '').toLowerCase();
    if (!msg.includes('fetch failed') && !msg.includes('network') && !msg.includes('econnreset')) {
      break;
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  if (upErr) {
    console.warn('Profile photo upload error:', upErr.message);
    return {
      ok: false,
      status: 400,
      message: 'Could not upload profile photo. Please check file type and try again.'
    };
  }

  // Delete user's old custom uploaded avatar object inside their own folder (non-blocking)
  const oldPath = extractOwnedObjectPath(previousUrl, folder);
  if (oldPath && oldPath !== objectPath) {
    supabase.storage.from(PROFILE_BUCKET).remove([oldPath]).catch(() => {});
  }

  const { data: pubData } = supabase.storage.from(PROFILE_BUCKET).getPublicUrl(objectPath);
  return {
    ok: true,
    url: pubData?.publicUrl || '',
    objectPath
  };
};

export const deleteProfilePhotoFromStorage = async ({ reqUser, currentUrl = '' }) => {
  const folder = getOwnerFolder(reqUser);
  if (isTestRuntime() && testHandlers?.remove) {
    return testHandlers.remove({ folder, currentUrl });
  }

  const ownedPath = extractOwnedObjectPath(currentUrl, folder);
  if (!ownedPath) return { ok: true };

  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };

  try {
    await supabase.storage.from(PROFILE_BUCKET).remove([ownedPath]);
  } catch {
    // Non-blocking cleanup
  }
  return { ok: true };
};
