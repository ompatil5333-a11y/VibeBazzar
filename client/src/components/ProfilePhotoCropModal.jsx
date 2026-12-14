import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RefreshCw,
  Check,
  Move,
  AlertCircle,
  Loader2
} from 'lucide-react';

const PREVIEW_SIZE = 248;
const EXPORT_SIZE = 512;

/**
 * Shared canvas renderer so the interactive preview and final exported 512x512 avatar match pixel-for-pixel.
 */
function renderCroppedAvatar(canvas, size, img, { zoom, rotation, offsetX, offsetY }) {
  if (!canvas || !img) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  canvas.width = size;
  canvas.height = size;
  ctx.clearRect(0, 0, size, size);

  const isQuarterTurn = rotation % 180 !== 0;
  const rotW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
  const rotH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
  const baseScale = Math.max(PREVIEW_SIZE / rotW, PREVIEW_SIZE / rotH);
  const ratio = size / PREVIEW_SIZE;

  ctx.save();
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(0, 0, size, size);

  ctx.translate(size / 2 + offsetX * ratio, size / 2 + offsetY * ratio);
  ctx.rotate((rotation * Math.PI) / 180);
  const scale = baseScale * zoom * ratio;
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

function clampOffset(offsetX, offsetY, img, zoom, rotation) {
  if (!img) return { x: 0, y: 0 };
  const isQuarterTurn = rotation % 180 !== 0;
  const rotW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
  const rotH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
  const baseScale = Math.max(PREVIEW_SIZE / rotW, PREVIEW_SIZE / rotH);
  const drawnW = rotW * baseScale * zoom;
  const drawnH = rotH * baseScale * zoom;
  const maxX = Math.max(0, (drawnW - PREVIEW_SIZE) / 2);
  const maxY = Math.max(0, (drawnH - PREVIEW_SIZE) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, offsetX)),
    y: Math.max(-maxY, Math.min(maxY, offsetY))
  };
}

export const ProfilePhotoCropModal = ({
  imageSrc,
  initialFileName = 'profile-photo',
  onClose,
  onConfirmUpload,
  uploading = false,
  errorMessage = ''
}) => {
  const previewCanvasRef = useRef(null);
  const loadedImageRef = useRef(null);
  const dragStateRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const [imageReady, setImageReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setImageReady(false);
    setLoadError('');
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    if (!imageSrc) return;

    const img = new Image();
    img.onload = () => {
      loadedImageRef.current = img;
      setImageReady(true);
    };
    img.onerror = () => {
      setLoadError('Unable to read this image file. Please try another JPG, PNG, or WEBP photo.');
    };
    img.src = imageSrc;
  }, [imageSrc]);

  useEffect(() => {
    if (!imageReady || !loadedImageRef.current || !previewCanvasRef.current) return;
    renderCroppedAvatar(previewCanvasRef.current, PREVIEW_SIZE * 2, loadedImageRef.current, {
      zoom,
      rotation,
      offsetX: offset.x,
      offsetY: offset.y
    });
  }, [imageReady, zoom, rotation, offset]);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape' && !uploading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, uploading]);

  const handleZoomChange = useCallback(
    (nextZoomRaw) => {
      const nextZoom = Math.max(1, Math.min(3, Number(nextZoomRaw)));
      setZoom(nextZoom);
      setOffset((prev) => clampOffset(prev.x, prev.y, loadedImageRef.current, nextZoom, rotation));
    },
    [rotation]
  );

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setOffset((prev) => clampOffset(prev.x, prev.y, loadedImageRef.current, zoom, nextRot));
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e) => {
    if (!imageReady || uploading) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y
    };
  };

  const handlePointerMove = (e) => {
    if (!dragStateRef.current.active || !loadedImageRef.current) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    const clamped = clampOffset(
      dragStateRef.current.origX + dx,
      dragStateRef.current.origY + dy,
      loadedImageRef.current,
      zoom,
      rotation
    );
    setOffset(clamped);
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
  };

  const handleConfirm = async () => {
    if (!loadedImageRef.current || uploading) return;
    const exportCanvas = document.createElement('canvas');
    renderCroppedAvatar(exportCanvas, EXPORT_SIZE, loadedImageRef.current, {
      zoom,
      rotation,
      offsetX: offset.x,
      offsetY: offset.y
    });

    let dataUrl = exportCanvas.toDataURL('image/webp', 0.9);
    if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
      dataUrl = exportCanvas.toDataURL('image/jpeg', 0.9);
    }
    await onConfirmUpload(dataUrl);
  };

  return (
    <div
      className="vb-photo-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vb-photo-crop-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose();
      }}
    >
      <div className="vb-photo-modal-card">
        <div className="vb-photo-modal-head">
          <div>
            <h3 id="vb-photo-crop-title">Adjust Profile Photo</h3>
            <p title={initialFileName}>Drag to reposition and zoom to fit the circular avatar.</p>
          </div>
          <button
            type="button"
            className="vb-photo-modal-close"
            onClick={onClose}
            disabled={uploading}
            aria-label="Close photo editor"
          >
            <X size={18} />
          </button>
        </div>

        {(errorMessage || loadError) && (
          <div className="vb-auth-alert vb-auth-alert--error" style={{ marginBottom: 12 }}>
            <AlertCircle size={15} />
            <span>{errorMessage || loadError}</span>
          </div>
        )}

        <div className="vb-photo-stage-wrap">
          <div
            className={`vb-photo-crop-stage ${imageReady ? 'is-ready' : ''}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            role="application"
            aria-label="Circular photo crop viewport. Drag to reposition."
          >
            <canvas ref={previewCanvasRef} className="vb-photo-crop-canvas" />
            <div className="vb-photo-crop-ring" aria-hidden="true" />
          </div>
          <span className="vb-photo-drag-hint">
            <Move size={13} /> Drag inside circle to frame • Zoom {Math.round(zoom * 100)}%
          </span>
        </div>

        <div className="vb-photo-controls">
          <div className="vb-photo-zoom-row">
            <button
              type="button"
              className="vb-photo-icon-btn"
              onClick={() => handleZoomChange(zoom - 0.15)}
              disabled={!imageReady || zoom <= 1 || uploading}
              aria-label="Zoom out"
            >
              <ZoomOut size={16} />
            </button>
            <input
              type="range"
              min="1"
              max="3"
              step="0.05"
              value={zoom}
              disabled={!imageReady || uploading}
              onChange={(e) => handleZoomChange(e.target.value)}
              aria-label="Zoom level"
              className="vb-photo-zoom-slider"
            />
            <button
              type="button"
              className="vb-photo-icon-btn"
              onClick={() => handleZoomChange(zoom + 0.15)}
              disabled={!imageReady || zoom >= 3 || uploading}
              aria-label="Zoom in"
            >
              <ZoomIn size={16} />
            </button>
            <button
              type="button"
              className="vb-photo-icon-btn"
              onClick={handleRotate}
              disabled={!imageReady || uploading}
              title="Rotate 90 degrees"
              aria-label="Rotate 90 degrees"
            >
              <RotateCw size={15} />
            </button>
            <button
              type="button"
              className="vb-photo-icon-btn"
              onClick={handleReset}
              disabled={!imageReady || uploading}
              title="Reset framing"
              aria-label="Reset crop"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        <div className="vb-photo-modal-actions">
          <button
            type="button"
            className="vb-btn-secondary-outline"
            onClick={onClose}
            disabled={uploading}
          >
            Cancel
          </button>
          <button
            type="button"
            className="vb-auth-primary-btn vb-photo-save-btn"
            onClick={handleConfirm}
            disabled={!imageReady || uploading || Boolean(loadError)}
          >
            {uploading ? (
              <>
                <Loader2 size={16} className="vb-spin" /> Saving Photo...
              </>
            ) : (
              <>
                <Check size={16} /> Save Profile Photo
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
