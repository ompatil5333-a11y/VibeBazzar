import crypto from 'crypto';
import { getSupabaseClient } from '../config/supabase.js';

export const RELOVED_BUCKET = 'reloved-images';
export const MAX_RELOVED_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_RELOVED_LISTING_IMAGES = 10;
export const ALLOWED_RELOVED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

let bucketEnsured = false;
let testHandlers = null;

export const setRelovedStorageHandlersForTests = (handlers) => {
  testHandlers = handlers;
};

const isTestRuntime = () =>
  process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

export const getRelovedOwnerFolder = (reqUser) => {
  if (reqUser?.supabaseUid && String(reqUser.supabaseUid).trim()) {
    return String(reqUser.supabaseUid).trim();
  }
  return `user-${reqUser?.id || 'guest'}`;
};

export const detectRelovedImageMagicBytes = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
};

export const parseRelovedBase64Image = (rawDataUrl) => {
  if (!rawDataUrl || typeof rawDataUrl !== 'string') {
    return { ok: false, status: 400, message: 'No image data provided.' };
  }
  const match = rawDataUrl.trim().match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return {
      ok: false,
      status: 400,
      message: 'Invalid image payload. Only JPG, PNG, or WEBP base64 images are accepted.'
    };
  }
  const declaredMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_RELOVED_MIMES.includes(declaredMime)) {
    return {
      ok: false,
      status: 400,
      message: 'Unsupported image format. Please use JPG, PNG, or WEBP.'
    };
  }
  const cleanB64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.length || buffer.length > MAX_RELOVED_IMAGE_BYTES) {
    return {
      ok: false,
      status: 400,
      message: 'Image exceeds the 5 MB maximum upload size.'
    };
  }
  const detected = detectRelovedImageMagicBytes(buffer);
  if (!detected) {
    return {
      ok: false,
      status: 400,
      message: 'Invalid or corrupted image file. Magic-byte verification failed.'
    };
  }
  return {
    ok: true,
    buffer,
    mimeType: detected.mimeType,
    ext: detected.ext,
    sizeBytes: buffer.length
  };
};

export const ensureRelovedImagesBucket = async () => {
  if (bucketEnsured) return true;
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  try {
    const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
    if (listErr) return false;
    const exists = Array.isArray(buckets) && buckets.some((b) => b.name === RELOVED_BUCKET);
    if (!exists) {
      const { error: createErr } = await supabase.storage.createBucket(RELOVED_BUCKET, {
        public: true,
        fileSizeLimit: MAX_RELOVED_IMAGE_BYTES,
        allowedMimeTypes: ALLOWED_RELOVED_MIMES
      });
      if (createErr && !String(createErr.message || '').toLowerCase().includes('already exists')) {
        return false;
      }
    }
    bucketEnsured = true;
    return true;
  } catch {
    return false;
  }
};

export const uploadRelovedImageToStorage = async ({ reqUser, rawDataUrl, scope = 'listings' }) => {
  const parsed = parseRelovedBase64Image(rawDataUrl);
  if (!parsed.ok) return parsed;

  const folder = getRelovedOwnerFolder(reqUser);
  const safeScope = scope === 'chat' ? 'chat' : scope === 'seller' ? 'seller' : 'listings';
  const objectPath = `${folder}/${safeScope}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${parsed.ext}`;

  if (isTestRuntime()) {
    if (testHandlers?.upload) {
      return testHandlers.upload({ folder, objectPath, ...parsed });
    }
    return {
      ok: true,
      url: `/storage/reloved-images/${objectPath}`,
      storagePath: objectPath
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      status: 503,
      message: 'ReLoved image storage is currently unavailable. Configure Supabase storage credentials.'
    };
  }

  const ready = await ensureRelovedImagesBucket();
  if (!ready) {
    return {
      ok: false,
      status: 503,
      message: 'Could not initialize reloved-images storage bucket.'
    };
  }

  const { error } = await supabase.storage.from(RELOVED_BUCKET).upload(objectPath, parsed.buffer, {
    contentType: parsed.mimeType,
    upsert: true,
    cacheControl: '3600'
  });

  if (error) {
    return {
      ok: false,
      status: 400,
      message: error.message || 'Image upload failed.'
    };
  }

  const { data: pub } = supabase.storage.from(RELOVED_BUCKET).getPublicUrl(objectPath);
  return {
    ok: true,
    url: pub?.publicUrl || '',
    storagePath: objectPath
  };
};

export const deleteRelovedImageFromStorage = async ({ reqUser, storagePath }) => {
  if (!storagePath || typeof storagePath !== 'string') return { ok: true };
  const folder = getRelovedOwnerFolder(reqUser);
  if (!storagePath.startsWith(`${folder}/`)) {
    return { ok: false, status: 403, message: 'Cannot delete another user image.' };
  }
  if (isTestRuntime() && testHandlers?.remove) {
    return testHandlers.remove({ folder, storagePath });
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };
  await supabase.storage.from(RELOVED_BUCKET).remove([storagePath]).catch(() => {});
  return { ok: true };
};
