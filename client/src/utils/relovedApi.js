export const formatINR = (amount) => {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '₹0';
  return `₹${Math.round(num).toLocaleString('en-IN')}`;
};

export const formatRelativeTime = (isoDate) => {
  if (!isoDate) return 'Just now';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(isoDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export const updateRelovedSeoTags = (title, description) => {
  if (typeof document === 'undefined') return;
  document.title = title ? `${title} | VibeBazzar ReLoved` : 'VibeBazzar ReLoved — Buy & Sell Pre-Loved Products';
  let meta = document.querySelector('meta[name="description"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'description');
    document.head.appendChild(meta);
  }
  meta.setAttribute(
    'content',
    description || 'Buy smarter, sell easier. Trusted pre-loved marketplace by VibeBazzar.'
  );
};

export async function relovedRequest(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api/reloved${path}`, {
    method,
    credentials: 'include',
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {})
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = { success: false, message: 'Unexpected server response.' };
  }
  if (!res.ok || data?.success === false) {
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const showRelovedToast = (setToast, { type = 'info', title = '', message = '' }) => {
  if (!setToast) return;
  setToast({
    visible: true,
    type,
    title:
      title ||
      (type === 'error'
        ? 'Action Required'
        : type === 'success'
        ? 'Done'
        : 'VibeBazzar ReLoved'),
    message,
    image: '/assets/images/logo/vibe-3d-logo.jpg',
    time: 'Just now'
  });
};

const ALLOWED_CLIENT_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_CLIENT_BYTES = 5 * 1024 * 1024;

export const compressImageFileToDataUrl = (file, maxSide = 1280, quality = 0.84) =>
  new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file selected.'));
    const mime = String(file.type || '').toLowerCase();
    const extOk = /\.(jpe?g|png|webp)$/i.test(file.name || '');
    if ((!mime && !extOk) || (mime && !ALLOWED_CLIENT_IMAGE_TYPES.has(mime))) {
      return reject(new Error('Only JPG, JPEG, PNG, and WEBP images are allowed.'));
    }
    if (file.size > MAX_CLIENT_BYTES * 2) {
      return reject(new Error('Original file is too large (over 10 MB before compression).'));
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = async () => {
        try {
          if (typeof img.decode === 'function') {
            await img.decode().catch(() => {});
          }
          let { width, height } = img;
          if (!width || !height) {
            return resolve(rawDataUrl);
          }
          if (width > maxSide || height > maxSide) {
            const ratio = Math.min(maxSide / width, maxSide / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            return resolve(rawDataUrl);
          }
          // Fill neutral white backdrop so transparent PNG/WEBP never turn black or wash out
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let outUrl = canvas.toDataURL('image/jpeg', quality);
          if (!outUrl || !outUrl.startsWith('data:image/') || outUrl.length < 64) {
            outUrl = canvas.toDataURL('image/png');
          }
          if (!outUrl || !outUrl.startsWith('data:image/') || outUrl.length < 64) {
            outUrl = rawDataUrl;
          }
          resolve(outUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
