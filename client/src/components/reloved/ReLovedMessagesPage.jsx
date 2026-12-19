import React, { useEffect, useRef, useState } from 'react';
import { Ban, CheckCheck, Flag, Handshake, ImagePlus, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import {
  compressImageFileToDataUrl,
  formatINR,
  formatRelativeTime,
  relovedRequest,
  updateRelovedSeoTags
} from '../../utils/relovedApi';

export const ReLovedMessagesPage = ({ searchString = '', roleFilter = 'all', embedded = false, onUnreadSync }) => {
  const { relovedUser: user, relovedToken: token, navigateReloved, setToast } = useShop();
  const params = new URLSearchParams(searchString || '');
  const requestedConvId = params.get('conv') || '';

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(requestedConvId);
  const [threadData, setThreadData] = useState(null);
  const [msgText, setMsgText] = useState('');
  const [sending, setSending] = useState(false);
  const [counterVal, setCounterVal] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!embedded) updateRelovedSeoTags('Messages & Offers');
  }, [embedded]);

  const loadConversations = async () => {
    if (!token && !user) return;
    try {
      const res = await relovedRequest(`/conversations?role=${encodeURIComponent(roleFilter)}`, { token });
      const list = res.data || [];
      setConversations(list);
      onUnreadSync?.(list.reduce((s, c) => s + Number(c.unreadCount || 0), 0));
      if (requestedConvId) {
        setActiveConvId(requestedConvId);
      } else if (!activeConvId && list.length > 0) {
        setActiveConvId(list[0].id);
      }
    } catch {}
  };

  const loadThread = async (cid) => {
    if (!cid || (!token && !user)) return;
    try {
      const res = await relovedRequest(`/conversations/${encodeURIComponent(cid)}/messages`, { token });
      setThreadData(res);
    } catch {}
  };

  useEffect(() => {
    loadConversations();
  }, [token, user?.id, roleFilter]);

  useEffect(() => {
    if (activeConvId) loadThread(activeConvId);
  }, [activeConvId, token]);

  // Real-time refresh polling while active on Messages page
  useEffect(() => {
    const id = setInterval(() => {
      loadConversations();
      if (activeConvId) loadThread(activeConvId);
    }, 4500);
    return () => clearInterval(id);
  }, [activeConvId, token]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [threadData?.messages?.length]);

  const handleSendText = async (e) => {
    e.preventDefault();
    if (!msgText.trim() || !activeConvId) return;
    setSending(true);
    try {
      await relovedRequest(`/conversations/${encodeURIComponent(activeConvId)}/messages`, {
        method: 'POST',
        token,
        body: { messageType: 'text', content: msgText.trim() }
      });
      setMsgText('');
      await Promise.all([loadThread(activeConvId), loadConversations()]);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setSending(false);
    }
  };

  const handleSendImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeConvId) return;
    setSending(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1080, 0.82);
      const upRes = await relovedRequest('/listings/upload-image', {
        method: 'POST',
        token,
        body: { imageData: dataUrl, scope: 'chat' }
      });
      await relovedRequest(`/conversations/${encodeURIComponent(activeConvId)}/messages`, {
        method: 'POST',
        token,
        body: { messageType: 'image', content: 'Shared an image', attachmentUrl: upRes.url }
      });
      await Promise.all([loadThread(activeConvId), loadConversations()]);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    } finally {
      setSending(false);
      e.target.value = '';
    }
  };

  const handleOfferAction = async (offerId, action) => {
    try {
      await relovedRequest(`/offers/${encodeURIComponent(offerId)}`, {
        method: 'PATCH',
        token,
        body: {
          action,
          ...(action === 'counter' ? { counterAmount: Number(counterVal) } : {})
        }
      });
      setCounterVal('');
      setToast?.({ type: 'success', message: `Offer updated (${action})` });
      loadThread(activeConvId);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleBlockToggle = async () => {
    if (!threadData?.conversation) return;
    const isBlocked = threadData.conversation.status === 'blocked';
    try {
      await relovedRequest(`/conversations/${encodeURIComponent(activeConvId)}/block`, {
        method: 'POST',
        token,
        body: { block: !isBlocked }
      });
      setToast?.({ type: 'info', message: isBlocked ? 'Conversation unblocked.' : 'User blocked from messaging in this thread.' });
      loadThread(activeConvId);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleReportConv = async () => {
    if (!activeConvId) return;
    try {
      await relovedRequest('/reports', {
        method: 'POST',
        token,
        body: {
          targetType: 'conversation',
          targetId: activeConvId,
          reason: 'Suspicious behavior or advance payment request',
          details: 'Reported directly from ReLoved Chat'
        }
      });
      setToast?.({ type: 'success', message: 'Conversation reported to ReLoved Safety Team.' });
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const handleStartHandover = async (agreedAmount) => {
    const conv = threadData?.conversation;
    if (!conv?.listing) return;
    try {
      await relovedRequest('/transactions', {
        method: 'POST',
        token,
        body: {
          listingId: conv.listing.id,
          conversationId: conv.id,
          buyerUserId: conv.buyerUserId,
          agreedPrice: Number(agreedAmount || conv.listing.sellingPrice),
          handoverMode: 'local_pickup',
          meetingLocation: conv.listing.city
        }
      });
      setToast?.({ type: 'success', message: 'Handover transaction started! Check Account -> ReLoved Activity to complete & review.' });
      loadThread(activeConvId);
    } catch (err) {
      setToast?.({ type: 'error', message: err.message });
    }
  };

  const conv = threadData?.conversation || null;
  const offers = threadData?.offers || [];
  const latestOffer = offers[0] || null;
  const isSellerInThread = conv && user && Number(conv.sellerUserId) === Number(user.id);

  const shellContent = (
    <div className="rl-chat-shell">
      {/* Left Conversation List */}
      <aside className="rl-chat-list">
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #EAE7F5', fontWeight: 800, color: '#151C2C' }}>
          Chats &amp; Negotiations ({conversations.length})
        </div>
        {conversations.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: '#858585' }}>
            No conversations yet. Click Chat with Seller on any listing to start negotiating.
          </div>
        ) : (
          conversations.map((c) => {
            const isAct = c.id === activeConvId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveConvId(c.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  padding: 12,
                  border: 'none',
                  borderBottom: '1px solid #F1EFF8',
                  background: isAct ? '#F5F3FC' : '#FFFFFF',
                  textAlign: 'left',
                  cursor: 'pointer'
                }}
              >
                <img
                  src={c.listing?.coverImage || '/assets/images/logo/vibe-3d-logo.jpg'}
                  alt=""
                  style={{ width: 46, height: 46, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13.5, color: '#151C2C', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.roleInChat === 'buyer' ? c.sellerName : c.buyerName}
                    </strong>
                    {c.unreadCount > 0 && <span className="rl-badge-pill">{c.unreadCount}</span>}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#7655D9', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.listing?.title}
                  </div>
                  <div style={{ fontSize: 12, color: '#858585', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.lastMessagePreview || 'Open conversation'}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </aside>

      {/* Right Active Thread */}
      <section className="rl-chat-pane">
        {!conv ? (
          <div style={{ margin: 'auto', padding: 30, textAlign: 'center', color: '#858585' }}>
            Select a conversation to view messages and price offers.
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #EAE7F5', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => conv.listing && navigateReloved(`/reloved/product/${conv.listing.id}`)}>
                <img
                  src={conv.listing?.coverImage || '/assets/images/logo/vibe-3d-logo.jpg'}
                  alt=""
                  style={{ width: 42, height: 42, borderRadius: 10, objectFit: 'cover' }}
                />
                <div>
                  <strong style={{ fontSize: 14, color: '#151C2C', display: 'block' }}>{conv.listing?.title}</strong>
                  <span style={{ fontSize: 12, color: '#7655D9', fontWeight: 700 }}>
                    {formatINR(conv.listing?.sellingPrice)} •{' '}
                    {conv.roleInChat === 'buyer' ? conv.sellerName : conv.buyerName}
                    {conv.sellerVerified && <ShieldCheck size={12} style={{ verticalAlign: 'middle', marginLeft: 4 }} />}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="rl-btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={handleBlockToggle}>
                  <Ban size={13} /> {conv.status === 'blocked' ? 'Unblock' : 'Block'}
                </button>
                <button type="button" className="rl-btn-secondary" style={{ padding: '6px 10px', fontSize: 12, color: '#DC2626' }} onClick={handleReportConv}>
                  <Flag size={13} /> Report
                </button>
              </div>
            </div>

            {/* Active Offer Bar */}
            {latestOffer && (
              <div style={{ background: '#F5F3FC', padding: '10px 16px', borderBottom: '1px solid #E2DFF0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12.5 }}>
                <div>
                  <Handshake size={14} color="#7655D9" style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  <strong>Offer Status: {latestOffer.status.toUpperCase()}</strong> • Buyer Offer{' '}
                  <strong>{formatINR(latestOffer.offeredAmount)}</strong>
                  {latestOffer.counterAmount ? ` • Counter: ${formatINR(latestOffer.counterAmount)}` : ''}
                  {latestOffer.agreedAmount ? ` • Agreed: ${formatINR(latestOffer.agreedAmount)}` : ''}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {isSellerInThread && latestOffer.status === 'pending' && (
                    <>
                      <button type="button" className="rl-btn-primary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleOfferAction(latestOffer.id, 'accept')}>
                        Accept
                      </button>
                      <input
                        type="number"
                        placeholder="Counter ₹"
                        value={counterVal}
                        onChange={(e) => setCounterVal(e.target.value)}
                        style={{ width: 90, padding: '4px 8px', borderRadius: 8, border: '1px solid #D5CEF0' }}
                      />
                      <button type="button" className="rl-btn-secondary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleOfferAction(latestOffer.id, 'counter')}>
                        Counter
                      </button>
                      <button type="button" className="rl-btn-secondary" style={{ padding: '5px 10px', fontSize: 12, color: '#DC2626' }} onClick={() => handleOfferAction(latestOffer.id, 'reject')}>
                        Reject
                      </button>
                    </>
                  )}
                  {!isSellerInThread && latestOffer.status === 'countered' && (
                    <>
                      <button type="button" className="rl-btn-primary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleOfferAction(latestOffer.id, 'accept_counter')}>
                        Accept Counter
                      </button>
                      <button type="button" className="rl-btn-secondary" style={{ padding: '5px 10px', fontSize: 12, color: '#DC2626' }} onClick={() => handleOfferAction(latestOffer.id, 'withdraw')}>
                        Withdraw
                      </button>
                    </>
                  )}
                  {latestOffer.status === 'accepted' && (threadData?.transactions || []).length === 0 && (
                    <button type="button" className="rl-btn-primary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => handleStartHandover(latestOffer.agreedAmount)}>
                      Arrange Pickup / Handover
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Safety Reminder */}
            <div style={{ padding: '7px 16px', background: '#FAF9FE', borderBottom: '1px solid #EAE7F5', fontSize: 11.5, color: '#858585', display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldAlert size={13} color="#7655D9" />
              <span>Never share OTPs or pay via unknown QR codes before inspecting the product in person.</span>
            </div>

            {/* Messages Scroll */}
            <div className="rl-chat-messages">
              {(threadData?.messages || []).map((m) => {
                const mine = user && Number(m.senderUserId) === Number(user.id);
                return (
                  <div
                    key={m.id}
                    className={`rl-msg-bubble ${m.messageType === 'offer' ? 'is-offer' : mine ? 'is-mine' : 'is-theirs'}`}
                  >
                    {m.attachmentUrl && (
                      <img
                        src={m.attachmentUrl}
                        alt="Attachment"
                        style={{ maxWidth: 220, borderRadius: 10, display: 'block', marginBottom: 6 }}
                      />
                    )}
                    <div>{m.content}</div>
                    <div style={{ fontSize: 10, opacity: 0.75, marginTop: 4, display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                      <span>{formatRelativeTime(m.createdAt)}</span>
                      {mine && m.readAt && <CheckCheck size={12} />}
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Input Footer */}
            {conv.status === 'blocked' ? (
              <div style={{ padding: 14, textAlign: 'center', background: '#FEF2F2', color: '#991B1B', fontSize: 13, fontWeight: 700 }}>
                Messaging is disabled because this conversation is blocked.
              </div>
            ) : (
              <form onSubmit={handleSendText} style={{ padding: 12, borderTop: '1px solid #EAE7F5', display: 'flex', gap: 8, alignItems: 'center' }}>
                <label className="rl-btn-secondary" style={{ padding: '8px 10px', cursor: 'pointer' }} title="Send Image">
                  <ImagePlus size={17} />
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleSendImage} />
                </label>
                <input
                  type="text"
                  placeholder="Write a message..."
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  style={{ flex: 1, border: '1.5px solid #E2DFF0', borderRadius: 10, padding: '9px 12px', fontSize: 13.5 }}
                />
                <button type="submit" className="rl-btn-primary" disabled={sending || !msgText.trim()}>
                  <Send size={15} /> Send
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );

  if (embedded) return shellContent;
  return (
    <div className="rl-container">
      {shellContent}
    </div>
  );
};
