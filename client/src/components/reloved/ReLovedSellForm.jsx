import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ImagePlus, ShieldCheck, Star, Trash2, UploadCloud } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import {
  compressImageFileToDataUrl,
  relovedRequest,
  updateRelovedSeoTags
} from '../../utils/relovedApi';

const CONDITIONS = ['Like New', 'Excellent', 'Good', 'Fair', 'For Parts / Repair'];

export const ReLovedSellForm = ({ categories = [], searchString = '', onDataChange }) => {
  const { user, token, navigateReloved, setToast } = useShop();
  const params = new URLSearchParams(searchString || '');
  const editListingId = params.get('edit') || '';

  const [seller, setSeller] = useState(null);
  const [loadingSeller, setLoadingSeller] = useState(true);

  // Become Seller Form
  const [sellerForm, setSellerForm] = useState({
    sellerName: user?.fullName || user?.username || '',
    profileImage: user?.profileImage || '/assets/images/logo/vibe-3d-logo.jpg',
    mobileNumber: user?.phone || '',
    city: 'Mumbai',
    state: 'Maharashtra',
    sellerType: 'individual',
    description: '',
    requestVerification: true
  });

  // Dynamic Listing Form
  const [form, setForm] = useState({
    title: '',
    categorySlug: 'mobiles',
    subcategory: '',
    brand: '',
    model: '',
    description: '',
    sellingPrice: '',
    originalPrice: '',
    isNegotiable: true,
    condition: 'Excellent',
    purchaseYear: '2024',
    warrantyInfo: '',
    city: 'Mumbai',
    state: 'Maharashtra',
    locality: '',
    pincode: '',
    deliveryAvailable: false,
    pickupAvailable: true,
    specs: {}
  });
  const [images, setImages] = useState([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedNote, setSubmittedNote] = useState('');

  useEffect(() => {
    updateRelovedSeoTags(editListingId ? 'Edit Listing' : 'Sell Pre-Loved Product');
  }, [editListingId]);

  useEffect(() => {
    if (!token && !user) return;
    setLoadingSeller(true);
    relovedRequest('/sellers/me', { token })
      .then((res) => {
        setSeller(res.data || null);
        if (res.data) {
          setForm((prev) => ({
            ...prev,
            city: prev.city || res.data.city,
            state: prev.state || res.data.state
          }));
        }
      })
      .catch(() => setSeller(null))
      .finally(() => setLoadingSeller(false));
  }, [token, user?.id]);

  useEffect(() => {
    if (!editListingId || (!token && !user)) return;
    relovedRequest(`/listings/${encodeURIComponent(editListingId)}?track=0`, { token })
      .then((res) => {
        const l = res.data?.listing;
        if (!l) return;
        setForm({
          title: l.title || '',
          categorySlug: l.categorySlug || 'mobiles',
          subcategory: l.subcategory || '',
          brand: l.brand || '',
          model: l.model || '',
          description: l.description || '',
          sellingPrice: String(l.sellingPrice || ''),
          originalPrice: l.originalPrice ? String(l.originalPrice) : '',
          isNegotiable: Boolean(l.isNegotiable),
          condition: l.condition || 'Excellent',
          purchaseYear: l.purchaseYear ? String(l.purchaseYear) : '',
          warrantyInfo: l.warrantyInfo || '',
          city: l.city || '',
          state: l.state || '',
          locality: l.locality || '',
          pincode: l.pincode || '',
          deliveryAvailable: Boolean(l.deliveryAvailable),
          pickupAvailable: l.pickupAvailable !== false,
          specs: l.specs || {}
        });
        setImages(l.images || []);
      })
      .catch(() => {});
  }, [editListingId, token, user?.id]);

  const activeCategory = categories.find((c) => c.slug === form.categorySlug) || categories[0] || null;

  const handleRegisterSeller = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await relovedRequest('/sellers/register', {
        method: 'POST',
        token,
        body: sellerForm
      });
      setSeller(res.seller || res.data);
      setForm((f) => ({ ...f, city: sellerForm.city, state: sellerForm.state }));
      setToast?.({ type: 'success', message: 'Seller profile created! You can now post your first product.' });
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSellerAvatarPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 640, 0.85);
      const res = await relovedRequest('/listings/upload-image', {
        method: 'POST',
        token,
        body: { imageData: dataUrl, scope: 'seller' }
      });
      setSellerForm((prev) => ({ ...prev, profileImage: res.url }));
      setToast?.({ type: 'success', message: 'Seller photo uploaded!' });
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setUploadingImg(false);
    }
  };

  const handleListingImagesSelected = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (images.length + files.length > 10) {
      setToast?.({ type: 'error', message: 'Maximum 10 images allowed per listing.' });
      return;
    }
    setUploadingImg(true);
    try {
      const uploaded = [];
      for (const file of files) {
        const dataUrl = await compressImageFileToDataUrl(file, 1280, 0.84);
        const res = await relovedRequest('/listings/upload-image', {
          method: 'POST',
          token,
          body: { imageData: dataUrl, scope: 'listings' }
        });
        uploaded.push({
          id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          imageUrl: res.url,
          storagePath: res.storagePath || '',
          isCover: false
        });
      }
      setImages((prev) => {
        const merged = [...prev, ...uploaded].slice(0, 10);
        if (merged.length && !merged.some((i) => i.isCover)) merged[0].isCover = true;
        return merged;
      });
      setToast?.({ type: 'success', message: `${uploaded.length} image(s) compressed and uploaded.` });
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const moveImage = (idx, dir) => {
    setImages((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const setCoverImage = (idx) => {
    setImages((prev) => prev.map((img, i) => ({ ...img, isCover: i === idx })));
  };

  const removeImage = (idx) => {
    setImages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length && !next.some((i) => i.isCover)) next[0].isCover = true;
      return next;
    });
  };

  const submitListing = async (saveAsDraft = false) => {
    setSubmitting(true);
    setSubmittedNote('');
    try {
      const payload = {
        ...form,
        sellingPrice: Number(form.sellingPrice),
        originalPrice: form.originalPrice ? Number(form.originalPrice) : null,
        purchaseYear: form.purchaseYear ? Number(form.purchaseYear) : null,
        images,
        saveAsDraft,
        submitForApproval: !saveAsDraft
      };

      if (editListingId) {
        await relovedRequest(`/listings/${encodeURIComponent(editListingId)}`, {
          method: 'PUT',
          token,
          body: payload
        });
      } else {
        await relovedRequest('/listings', {
          method: 'POST',
          token,
          body: payload
        });
      }

      onDataChange?.();
      setSubmittedNote(
        saveAsDraft
          ? 'Saved as Draft inside your Seller Dashboard.'
          : 'Submitted! Your listing is now Pending Approval and will go live once reviewed by a ReLoved Moderator.'
      );
      setToast?.({
        type: 'success',
        message: saveAsDraft ? 'Draft saved!' : 'Listing submitted for Admin approval!'
      });
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingSeller) {
    return (
      <div className="rl-container">
        <div className="rl-panel" style={{ marginTop: 24, textAlign: 'center', padding: 40 }}>
          Checking your ReLoved seller account...
        </div>
      </div>
    );
  }

  // Step 1: Become a Seller Onboarding
  if (!seller) {
    return (
      <div className="rl-container" style={{ maxWidth: 780 }}>
        <div className="rl-panel" style={{ marginTop: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <ShieldCheck size={24} color="#7655D9" />
            <h1 style={{ margin: 0, fontSize: 24, color: '#151C2C' }}>Become a ReLoved Seller</h1>
          </div>
          <p style={{ color: '#858585', marginTop: 0 }}>
            Link a dedicated Seller Profile to your existing VibeBazzar account. Verification badges are granted after moderator review.
          </p>

          <form onSubmit={handleRegisterSeller} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <img
                src={sellerForm.profileImage}
                alt="Seller"
                style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: '2px solid #7655D9' }}
              />
              <div>
                <label className="rl-btn-secondary" style={{ cursor: 'pointer', display: 'inline-flex', padding: '7px 14px', fontSize: 13 }}>
                  <ImagePlus size={15} /> {uploadingImg ? 'Uploading...' : 'Upload Seller Photo'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleSellerAvatarPick} />
                </label>
              </div>
            </div>

            <div className="rl-form-grid">
              <div className="rl-field">
                <label>Seller Display Name *</label>
                <input
                  type="text"
                  required
                  value={sellerForm.sellerName}
                  onChange={(e) => setSellerForm((s) => ({ ...s, sellerName: e.target.value }))}
                />
              </div>
              <div className="rl-field">
                <label>Mobile Number *</label>
                <input
                  type="tel"
                  required
                  placeholder="+91 98XXXXXXXX"
                  value={sellerForm.mobileNumber}
                  onChange={(e) => setSellerForm((s) => ({ ...s, mobileNumber: e.target.value }))}
                />
              </div>
              <div className="rl-field">
                <label>City *</label>
                <input
                  type="text"
                  required
                  value={sellerForm.city}
                  onChange={(e) => setSellerForm((s) => ({ ...s, city: e.target.value }))}
                />
              </div>
              <div className="rl-field">
                <label>State *</label>
                <input
                  type="text"
                  required
                  value={sellerForm.state}
                  onChange={(e) => setSellerForm((s) => ({ ...s, state: e.target.value }))}
                />
              </div>
              <div className="rl-field">
                <label>Seller Type *</label>
                <select
                  value={sellerForm.sellerType}
                  onChange={(e) => setSellerForm((s) => ({ ...s, sellerType: e.target.value }))}
                >
                  <option value="individual">Individual Seller</option>
                  <option value="business">Verified Store / Business</option>
                </select>
              </div>
            </div>

            <div className="rl-field">
              <label>About You / Store Description</label>
              <textarea
                rows={3}
                placeholder="Tell buyers about the items you sell and preferred inspection areas."
                value={sellerForm.description}
                onChange={(e) => setSellerForm((s) => ({ ...s, description: e.target.value }))}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={sellerForm.requestVerification}
                onChange={(e) => setSellerForm((s) => ({ ...s, requestVerification: e.target.checked }))}
              />
              Request Seller Verification Review (Pending until approved by ReLoved Admin)
            </label>

            <button type="submit" className="rl-btn-primary" disabled={submitting}>
              {submitting ? 'Creating Seller Profile...' : 'Activate Seller Profile & Continue'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="rl-container" style={{ maxWidth: 940 }}>
      <div className="rl-panel" style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 23, color: '#151C2C' }}>
              {editListingId ? 'Edit ReLoved Listing' : 'Post a Pre-Loved Product'}
            </h1>
            <span style={{ fontSize: 12.5, color: '#858585' }}>
              Selling as <strong>{seller.sellerName}</strong> ({seller.verificationStatus.replace('_', ' ')})
            </span>
          </div>
          <button type="button" className="rl-btn-secondary" onClick={() => navigateReloved('/reloved/seller/dashboard')}>
            Go to Seller Dashboard
          </button>
        </div>

        {submittedNote && (
          <div style={{ padding: 14, borderRadius: 12, background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
              <CheckCircle2 size={18} />
              <span>{submittedNote}</span>
            </div>
            <div style={{ marginTop: 10, display: 'flex', gap: 10 }}>
              <button type="button" className="rl-btn-primary" onClick={() => navigateReloved('/reloved/seller/listings')}>
                Track Approval Status
              </button>
              <button type="button" className="rl-btn-secondary" onClick={() => setSubmittedNote('')}>
                Post Another Item
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitListing(false);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
        >
          {/* Category + Subcategory */}
          <div className="rl-form-grid">
            <div className="rl-field">
              <label>Category *</label>
              <select
                value={form.categorySlug}
                onChange={(e) => setForm((f) => ({ ...f, categorySlug: e.target.value, subcategory: '', specs: {} }))}
              >
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="rl-field">
              <label>Subcategory</label>
              <select
                value={form.subcategory}
                onChange={(e) => setForm((f) => ({ ...f, subcategory: e.target.value }))}
              >
                <option value="">Select Subcategory</option>
                {(activeCategory?.subcategories || []).map((sub) => (
                  <option key={sub} value={sub}>{sub}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="rl-form-grid">
            <div className="rl-field" style={{ gridColumn: '1 / -1' }}>
              <label>Product Title *</label>
              <input
                type="text"
                required
                minLength={4}
                placeholder="e.g., Apple iPhone 15 Pro 256GB Natural Titanium with Original Box"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>

            <div className="rl-field">
              <label>Brand</label>
              <input
                type="text"
                placeholder="e.g., Apple, Honda, Sony"
                value={form.brand}
                onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>Model</label>
              <input
                type="text"
                placeholder="e.g., iPhone 15 Pro, Classic 350"
                value={form.model}
                onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
              />
            </div>
          </div>

          {/* Dynamic Category-Specific Spec Fields */}
          {activeCategory?.spec_fields?.length > 0 && (
            <div style={{ background: '#F5F3FC', border: '1px solid #E2DFF0', borderRadius: 14, padding: 14 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#151C2C' }}>
                {activeCategory.name} Specifications
              </h3>
              <div className="rl-form-grid">
                {activeCategory.spec_fields.map((spec) => (
                  <div key={spec.key} className="rl-field">
                    <label>{spec.label}{spec.required ? ' *' : ''}</label>
                    {spec.type === 'select' ? (
                      <select
                        required={spec.required}
                        value={form.specs[spec.key] || ''}
                        onChange={(e) => setForm((f) => ({ ...f, specs: { ...f.specs, [spec.key]: e.target.value } }))}
                      >
                        <option value="">Select {spec.label}</option>
                        {spec.options.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={spec.type === 'number' ? 'number' : 'text'}
                        required={spec.required}
                        placeholder={spec.placeholder || ''}
                        value={form.specs[spec.key] || ''}
                        onChange={(e) => setForm((f) => ({ ...f, specs: { ...f.specs, [spec.key]: e.target.value } }))}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Condition, Pricing, Description */}
          <div className="rl-form-grid">
            <div className="rl-field">
              <label>Condition *</label>
              <select
                value={form.condition}
                onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value }))}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="rl-field">
              <label>Purchase Year</label>
              <input
                type="number"
                value={form.purchaseYear}
                onChange={(e) => setForm((f) => ({ ...f, purchaseYear: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>Selling Price (₹) *</label>
              <input
                type="number"
                required
                min={1}
                value={form.sellingPrice}
                onChange={(e) => setForm((f) => ({ ...f, sellingPrice: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>Original Retail Price (₹ Optional)</label>
              <input
                type="number"
                min={0}
                value={form.originalPrice}
                onChange={(e) => setForm((f) => ({ ...f, originalPrice: e.target.value }))}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13.5 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={form.isNegotiable}
                onChange={(e) => setForm((f) => ({ ...f, isNegotiable: e.target.checked }))}
              />
              Negotiable Price (Allow Offers)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={form.pickupAvailable}
                onChange={(e) => setForm((f) => ({ ...f, pickupAvailable: e.target.checked }))}
              />
              Pickup Available
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={form.deliveryAvailable}
                onChange={(e) => setForm((f) => ({ ...f, deliveryAvailable: e.target.checked }))}
              />
              Delivery Available
            </label>
          </div>

          <div className="rl-field">
            <label>Detailed Description &amp; Accessories Included *</label>
            <textarea
              rows={4}
              required
              placeholder="Describe scratches/battery health/accessories, reason for selling, and inspection details."
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          {/* Location */}
          <div className="rl-form-grid">
            <div className="rl-field">
              <label>City *</label>
              <input
                type="text"
                required
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>Locality / Area</label>
              <input
                type="text"
                placeholder="e.g., Bandra West"
                value={form.locality}
                onChange={(e) => setForm((f) => ({ ...f, locality: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>State</label>
              <input
                type="text"
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
              />
            </div>
            <div className="rl-field">
              <label>Warranty Info</label>
              <input
                type="text"
                placeholder="e.g., Invoice & 6 months brand warranty"
                value={form.warrantyInfo}
                onChange={(e) => setForm((f) => ({ ...f, warrantyInfo: e.target.value }))}
              />
            </div>
          </div>

          {/* Up to 10 Image Uploader */}
          <div style={{ border: '1.5px dashed #7655D9', borderRadius: 14, padding: 16, background: '#FAF9FE' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                <strong style={{ color: '#151C2C' }}>Upload Product Photos ({images.length}/10)</strong>
                <div style={{ fontSize: 12, color: '#858585' }}>
                  JPG, PNG, or WEBP • Auto-compressed before upload to Supabase <code>reloved-images</code>
                </div>
              </div>
              <label className="rl-btn-primary" style={{ cursor: 'pointer', padding: '8px 14px', fontSize: 13 }}>
                <UploadCloud size={16} />
                <span>{uploadingImg ? 'Uploading...' : 'Select Photos'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={handleListingImagesSelected}
                />
              </label>
            </div>

            {images.length > 0 && (
              <div className="rl-upload-grid">
                {images.map((img, i) => (
                  <div key={img.id || i} className="rl-upload-tile">
                    <img src={img.imageUrl} alt={`Upload ${i + 1}`} />
                    <div style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <button
                        type="button"
                        className="rl-cat-pill"
                        style={{
                          fontSize: 10.5,
                          padding: '3px 6px',
                          background: img.isCover ? '#7655D9' : '#EAE7F5',
                          color: img.isCover ? '#fff' : '#151C2C'
                        }}
                        onClick={() => setCoverImage(i)}
                      >
                        <Star size={10} /> {img.isCover ? 'Cover' : 'Set Cover'}
                      </button>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                        <button type="button" className="rl-search-clear" onClick={() => moveImage(i, -1)} aria-label="Move Left">
                          <ArrowLeft size={13} />
                        </button>
                        <button type="button" className="rl-search-clear" onClick={() => moveImage(i, 1)} aria-label="Move Right">
                          <ArrowRight size={13} />
                        </button>
                        <button type="button" className="rl-search-clear" style={{ color: '#DC2626' }} onClick={() => removeImage(i)} aria-label="Remove">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button type="submit" className="rl-btn-primary" disabled={submitting || uploadingImg}>
              {submitting ? 'Submitting...' : editListingId ? 'Save Changes & Submit' : 'Submit Listing for Approval'}
            </button>
            <button
              type="button"
              className="rl-btn-secondary"
              disabled={submitting || uploadingImg}
              onClick={() => submitListing(true)}
            >
              Save as Draft
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
