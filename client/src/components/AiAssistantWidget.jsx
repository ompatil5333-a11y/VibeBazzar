import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  X,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ShoppingBag,
  Heart,
  Package,
  Scale,
  Check,
  Copy,
  RefreshCw,
  SquarePen,
  Trash2,
  History,
  Maximize2,
  Minimize2,
  ArrowUpRight,
  LogIn,
  ShieldCheck,
  HelpCircle,
  Star,
  MessageSquare
} from 'lucide-react';
import { useShop } from '../context/ShopContext';

const STARTER_PROMPTS = {
  auto: [
    'Hello! How are you?',
    'Tell me a joke',
    'Mujhe phone chahiye',
    'Best headphones under ₹2,000',
    'What is your return policy?'
  ],
  en: [
    'Hello! How are you?',
    'Tell me something interesting',
    'Best shoes under ₹2,000',
    'Compare Puma vs Adidas shoes',
    'Track my latest order'
  ],
  hi: [
    'नमस्ते! आप कैसे हैं?',
    'कोई मज़ेदार चुटकुला सुनाओ',
    '₹2,000 के अंदर बेस्ट हेडफोन दिखाओ',
    'मेरा ऑर्डर कहाँ है?',
    'रिटर्न और रिफंड पॉलिसी बताओ'
  ]
};

const WELCOME_MESSAGES = {
  auto: 'Hey there! I am **VibeAI** 😊 Ask me anything — casual questions, quick math, shopping advice, or live VibeBazzar product deals, comparisons, and order tracking in **English, Hinglish, or Hindi**!',
  en: 'Hey there! I am **VibeAI** 😊 Ask me anything — everyday questions, quick calculations, product comparisons, live VibeBazzar deals, or order tracking!',
  hi: 'नमस्ते! मैं **VibeAI** हूँ 😊 मुझसे कुछ भी पूछें — सामान्य सवाल, सलाह, या VibeBazzar पर प्रोडक्ट सर्च, तुलना, ऑर्डर ट्रैकिंग व कार्ट सहायता!'
};

const INITIAL_CONTEXT = {
  inShoppingFlow: false,
  lastProductIds: [],
  lastCategory: 'all',
  lastBrand: '',
  lastQuery: '',
  lastMaxObservedPrice: null,
  pendingAction: null
};

function renderFormattedText(text = '') {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function createWelcomeMessage(lang = 'auto') {
  return {
    id: `welcome-${lang}-${Date.now()}`,
    role: 'assistant',
    language: lang === 'hi' ? 'hi' : 'en',
    text: WELCOME_MESSAGES[lang] || WELCOME_MESSAGES.auto,
    followUps: STARTER_PROMPTS[lang] || STARTER_PROMPTS.auto,
    isWelcome: true,
    createdAt: Date.now()
  };
}

function createSessionId() {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadSavedSessions(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 15) : [];
  } catch {
    return [];
  }
}

export const AiAssistantWidget = () => {
  const {
    user,
    token,
    cart,
    wishlist,
    recentlyViewed,
    activePage,
    formatPrice,
    addToCart,
    removeFromCart,
    clearCart,
    toggleWishlist,
    isInWishlist,
    openProductPage,
    openSearchPage,
    openCategoryPage,
    setActivePage,
    setIsCartOpen,
    requireAuthForPage
  } = useShop();

  const storageKey = `vibe_ai_sessions_${user?.id || 'guest'}`;

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [language, setLanguage] = useState('auto'); // 'auto' | 'en' | 'hi'
  const [sessionId, setSessionId] = useState(() => createSessionId());
  const [sessions, setSessions] = useState(() => loadSavedSessions(storageKey));
  const [messages, setMessages] = useState(() => [createWelcomeMessage('auto')]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [aiStatus, setAiStatus] = useState({ provider: 'grounded_engine', externalAiConfigured: false });
  const [compareBasket, setCompareBasket] = useState([]);
  const [convContext, setConvContext] = useState(INITIAL_CONTEXT);
  const [streamingMsgId, setStreamingMsgId] = useState(null);
  const [streamCharCount, setStreamCharCount] = useState(0);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const streamTimerRef = useRef(null);

  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }, []);

  const ttsSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.speechSynthesis);
  }, []);

  // Reload saved conversations cleanly if user signs in/out
  useEffect(() => {
    setSessions(loadSavedSessions(storageKey));
  }, [storageKey]);

  // Persist current conversation whenever user has sent >= 1 message
  useEffect(() => {
    const firstUserMsg = messages.find((m) => m.role === 'user');
    if (!firstUserMsg) return;

    const cleanTitle = firstUserMsg.text.slice(0, 42);
    const snapshot = {
      id: sessionId,
      title: cleanTitle,
      updatedAt: Date.now(),
      language,
      messages: messages.slice(-24),
      convContext
    };

    setSessions((prev) => {
      const rest = prev.filter((s) => s.id !== sessionId);
      const next = [snapshot, ...rest].slice(0, 15);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [messages, convContext, sessionId, language, storageKey]);

  // Progressive ChatGPT-style streaming text reveal animation
  useEffect(() => {
    if (!streamingMsgId) return undefined;
    const target = messages.find((m) => m.id === streamingMsgId);
    if (!target || !target.text) {
      setStreamingMsgId(null);
      return undefined;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setStreamCharCount(target.text.length);
      setStreamingMsgId(null);
      return undefined;
    }

    const totalLen = target.text.length;
    if (streamCharCount >= totalLen) {
      setStreamingMsgId(null);
      return undefined;
    }

    streamTimerRef.current = setTimeout(() => {
      const step = Math.max(2, Math.ceil(totalLen / 34));
      setStreamCharCount((prev) => Math.min(totalLen, prev + step));
    }, 20);

    return () => clearTimeout(streamTimerRef.current);
  }, [streamingMsgId, streamCharCount, messages]);

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/assistant/status', {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then((r) => r.json())
      .then((res) => {
        if (res?.success && res.assistant) {
          setAiStatus(res.assistant);
        }
      })
      .catch(() => {});
  }, [isOpen, token]);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading, isOpen, streamCharCount]);

  useEffect(() => {
    if (isOpen && !showHistory) {
      const timer = setTimeout(() => inputRef.current?.focus(), 200);
      return () => clearTimeout(timer);
    }
  }, [isOpen, showHistory]);

  useEffect(() => {
    const onEsc = (e) => {
      if (e.key === 'Escape' && isOpen) setIsOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      clearTimeout(streamTimerRef.current);
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
    };
  }, []);

  if (activePage === 'admin') return null;

  const finishActiveStreamImmediately = () => {
    clearTimeout(streamTimerRef.current);
    setStreamingMsgId(null);
  };

  const speakText = (rawText, msgLang = language, msgId = null) => {
    if (!ttsSupported) return;
    try {
      window.speechSynthesis.cancel();
      if (msgId && speakingId === msgId) {
        setSpeakingId(null);
        return;
      }
      const clean = String(rawText || '').replace(/\*\*/g, '').replace(/[#_`]/g, '');
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = msgLang === 'hi' || msgLang === 'hinglish' ? 'hi-IN' : 'en-IN';
      utter.rate = 1.02;
      utter.onend = () => setSpeakingId(null);
      utter.onerror = () => setSpeakingId(null);
      setSpeakingId(msgId);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeakingId(null);
    }
  };

  const copyMessageText = async (msg) => {
    const clean = String(msg?.text || '').replace(/\*\*/g, '');
    let ok = false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = clean;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1800);
  };

  const formatINRPrice = (val) => (
    formatPrice ? formatPrice(val) : `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`
  );

  const executeConfirmedAction = (pendingAction) => {
    if (!pendingAction || !pendingAction.type) return '';
    const prod = pendingAction.product;
    switch (pendingAction.type) {
      case 'CART_ADD':
        if (prod) {
          addToCart(prod, pendingAction.quantity || 1);
          return language === 'hi'
            ? `**${prod.title}** आपके कार्ट में जोड़ दिया गया है!`
            : `Added **${prod.title}** to your VibeBazzar cart!`;
        }
        return '';
      case 'CART_REMOVE':
        if (prod) {
          removeFromCart(prod.id);
          return language === 'hi'
            ? `**${prod.title}** आपके कार्ट से हटा दिया गया है।`
            : `Removed **${prod.title}** from your shopping cart.`;
        }
        return '';
      case 'CART_CLEAR':
        clearCart();
        return language === 'hi' ? 'आपका कार्ट खाली कर दिया गया है।' : 'Your shopping cart has been cleared.';
      case 'WISHLIST_ADD':
        if (prod && !isInWishlist(prod.id)) toggleWishlist(prod);
        return prod
          ? (language === 'hi' ? `**${prod.title}** आपकी विशलिस्ट में सेव हो गया है!` : `Saved **${prod.title}** to your wishlist!`)
          : '';
      case 'WISHLIST_REMOVE':
        if (prod && isInWishlist(prod.id)) toggleWishlist(prod);
        return prod
          ? (language === 'hi' ? `**${prod.title}** आपकी विशलिस्ट से हटा दिया गया है।` : `Removed **${prod.title}** from your wishlist.`)
          : '';
      default:
        return '';
    }
  };

  const handleConfirmCardAction = (msgId, pendingAction, approved) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, pendingActionResolved: approved ? 'confirmed' : 'cancelled' } : m
      )
    );
    setConvContext((prev) => ({ ...prev, pendingAction: null }));

    if (!approved) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'assistant',
          language,
          text: language === 'hi' ? 'क्रिया रद्द कर दी गई है।' : 'Cancelled cleanly! Let me know what else you need.',
          createdAt: Date.now()
        }
      ]);
      return;
    }

    const confirmationText = executeConfirmedAction(pendingAction);
    if (confirmationText) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'assistant',
          language,
          text: confirmationText,
          actions: pendingAction.type?.startsWith('CART')
            ? [{ type: 'OPEN_CART', label: language === 'hi' ? 'कार्ट देखें' : 'View Cart Drawer' }]
            : [{ type: 'OPEN_WISHLIST', label: language === 'hi' ? 'विशलिस्ट खोलें' : 'View Wishlist' }],
          createdAt: Date.now()
        }
      ]);
    }
  };

  const queueQuickCartConfirmation = (product) => {
    if (!product) return;
    if ((product.stock ?? 0) <= 0) {
      setErrorBanner(language === 'hi' ? 'यह प्रोडक्ट अभी स्टॉक में नहीं है।' : `"${product.title}" is currently out of stock.`);
      return;
    }
    const action = { type: 'CART_ADD', product, quantity: 1 };
    setConvContext((prev) => ({ ...prev, pendingAction: action }));
    setMessages((prev) => [
      ...prev,
      {
        id: `confirm-prompt-${Date.now()}`,
        role: 'assistant',
        language,
        text: language === 'hi'
          ? `कृपया पुष्टि करें: **${product.title}** (${formatINRPrice(product.price)}) को कार्ट में जोड़ें?`
          : `Confirm adding **${product.title}** (${formatINRPrice(product.price)}) to your shopping cart:`,
        pendingAction: action,
        createdAt: Date.now()
      }
    ]);
  };

  const toggleCompareCandidate = (product) => {
    setCompareBasket((prev) => {
      if (prev.some((p) => p.id === product.id)) {
        return prev.filter((p) => p.id !== product.id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), product];
      }
      return [...prev, product];
    });
  };

  const triggerSelectedComparison = async () => {
    if (compareBasket.length < 2 || isLoading) return;
    const names = compareBasket.map((p) => p.title).join(' vs ');
    await sendMessage(`Compare ${compareBasket.map((p) => p.brand).join(' vs ')}`, {
      overrideContext: {
        ...convContext,
        inShoppingFlow: true,
        lastProductIds: compareBasket.map((p) => p.id)
      },
      displayText: `Compare: ${names}`
    });
    setCompareBasket([]);
  };

  const sendMessage = async (rawText, opts = {}) => {
    const trimmed = String(rawText || inputValue).trim();
    if (!trimmed || isLoading) return;

    finishActiveStreamImmediately();
    setShowHistory(false);
    setErrorBanner('');
    setInputValue('');

    const isRegen = Boolean(opts.regenerate);
    let baseMessages = messages;

    if (isRegen) {
      baseMessages = messages.slice(0, -1);
      setMessages(baseMessages);
    } else {
      const userMsg = {
        id: `user-${Date.now()}`,
        role: 'user',
        rawPrompt: trimmed,
        text: opts.displayText || trimmed,
        language,
        createdAt: Date.now()
      };
      baseMessages = [...messages, userMsg];
      setMessages(baseMessages);
    }

    setIsLoading(true);

    try {
      const compactHistory = baseMessages.slice(-10).map((m) => ({
        role: m.role,
        text: m.text
      }));

      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          message: trimmed,
          language,
          history: compactHistory,
          context: opts.overrideContext || convContext,
          regenerate: isRegen,
          clientContext: {
            cart: cart.slice(0, 12).map((c) => ({
              id: c.id,
              title: c.title,
              brand: c.brand,
              category: c.category,
              price: c.price,
              quantity: c.quantity,
              imageDefault: c.imageDefault
            })),
            wishlist: wishlist.slice(0, 12).map((w) => ({
              id: w.id,
              title: w.title,
              brand: w.brand,
              category: w.category,
              price: w.price,
              imageDefault: w.imageDefault
            })),
            recentlyViewed: recentlyViewed.slice(0, 8).map((r) => ({
              id: r.id,
              title: r.title,
              brand: r.brand,
              category: r.category
            }))
          }
        })
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'Unable to reach VibeAI right now.');
      }

      if (data.contextUpdate) {
        setConvContext(data.contextUpdate);
      }

      let extraNote = '';
      if (data.executePendingAction) {
        extraNote = executeConfirmedAction(data.executePendingAction);
      }

      const assistantMsgId = `bot-${Date.now()}`;
      const replyText = extraNote || data.reply || '';

      const botMsg = {
        id: assistantMsgId,
        role: 'assistant',
        language: data.language || language,
        text: replyText,
        products: data.products || [],
        comparison: data.comparison || null,
        orders: data.orders || null,
        pendingAction: data.pendingAction || null,
        actions: data.actions || [],
        followUps: data.followUps || [],
        requiresAuth: Boolean(data.requiresAuth),
        promptUsed: trimmed,
        createdAt: Date.now()
      };

      setMessages((prev) => [...prev, botMsg]);
      setStreamCharCount(0);
      setStreamingMsgId(assistantMsgId);

      if (autoSpeak && replyText) {
        speakText(replyText, botMsg.language, assistantMsgId);
      }
    } catch (err) {
      setErrorBanner(err.message || 'Network issue. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const regenerateLastResponse = (msg) => {
    if (isLoading) return;
    const prevUser = [...messages].reverse().find((m) => m.role === 'user');
    const promptToRun = msg?.promptUsed || prevUser?.rawPrompt || prevUser?.text;
    if (!promptToRun) return;
    sendMessage(promptToRun, { regenerate: true });
  };

  const handleActionButton = (act) => {
    if (!act) return;
    switch (act.type) {
      case 'OPEN_LOGIN':
        requireAuthForPage('orders', 'Sign in to view your personal order tracking updates.');
        setIsOpen(false);
        break;
      case 'OPEN_ORDERS':
        setActivePage('orders');
        setIsOpen(false);
        break;
      case 'OPEN_CART':
        setIsCartOpen(true);
        break;
      case 'OPEN_WISHLIST':
        setActivePage('wishlist');
        setIsOpen(false);
        break;
      case 'OPEN_SUPPORT':
        setActivePage('support');
        setIsOpen(false);
        break;
      case 'OPEN_SEARCH':
        if (act.value) openSearchPage(act.value);
        setIsOpen(false);
        break;
      case 'OPEN_CATEGORY':
        if (act.value) openCategoryPage(act.value);
        setIsOpen(false);
        break;
      default:
        break;
    }
  };

  const toggleVoiceInput = () => {
    if (!speechSupported) {
      setErrorBanner(
        language === 'hi'
          ? 'इस ब्राउज़र में वॉइस इनपुट समर्थित नहीं है।'
          : 'Voice input is not supported in this browser. Try Chrome or Edge!'
      );
      return;
    }

    if (isListening && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      setIsListening(false);
      return;
    }

    setErrorBanner('');
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRec();
    rec.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setIsListening(true);
    rec.onend = () => setIsListening(false);
    rec.onerror = (ev) => {
      setIsListening(false);
      if (ev?.error === 'not-allowed') {
        setErrorBanner(
          language === 'hi'
            ? 'माइक्रोफ़ोन अनुमति अस्वीकार की गई।'
            : 'Microphone permission was denied. Please allow mic access.'
        );
      }
    };
    rec.onresult = (event) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setInputValue(transcript.trim());
        sendMessage(transcript.trim());
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const switchLanguage = (nextLang) => {
    setLanguage(nextLang);
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].isWelcome) {
        return [createWelcomeMessage(nextLang)];
      }
      return prev;
    });
  };

  const startNewChat = () => {
    finishActiveStreamImmediately();
    setShowHistory(false);
    setSessionId(createSessionId());
    setConvContext(INITIAL_CONTEXT);
    setCompareBasket([]);
    setErrorBanner('');
    setMessages([createWelcomeMessage(language)]);
  };

  const clearCurrentChat = () => {
    finishActiveStreamImmediately();
    setConvContext(INITIAL_CONTEXT);
    setCompareBasket([]);
    setErrorBanner('');
    setMessages([createWelcomeMessage(language)]);
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const loadSession = (sess) => {
    if (!sess) return;
    finishActiveStreamImmediately();
    setSessionId(sess.id);
    setLanguage(sess.language || 'auto');
    setMessages(Array.isArray(sess.messages) && sess.messages.length > 0 ? sess.messages : [createWelcomeMessage(sess.language || 'auto')]);
    setConvContext(sess.convContext || INITIAL_CONTEXT);
    setShowHistory(false);
  };

  const deleteSession = (ev, idToRemove) => {
    ev.stopPropagation();
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== idToRemove);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
    if (idToRemove === sessionId) {
      startNewChat();
    }
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          className={`vb-ai-fab ${activePage === 'account' ? 'is-above-mobile-dock' : ''}`}
          onClick={() => setIsOpen(true)}
          aria-label="Open VibeAI Conversational Assistant"
        >
          <span className="vb-ai-fab-ring" aria-hidden="true" />
          <span className="vb-ai-fab-orb">
            <Sparkles size={20} />
          </span>
          <span className="vb-ai-fab-label">
            <strong>VibeAI</strong>
            <small>{language === 'hi' ? 'चैट व शॉपिंग' : 'Chat & Shop'}</small>
          </span>
        </button>
      )}

      {isOpen && (
        <aside
          className={`vb-ai-drawer ${isExpanded ? 'is-expanded' : ''}`}
          role="dialog"
          aria-label="VibeBazzar VibeAI Conversational Assistant"
        >
          {/* ChatGPT-grade Header */}
          <header className="vb-ai-header">
            <div className="vb-ai-header-id">
              <div className="vb-ai-header-orb">
                <Sparkles size={18} />
              </div>
              <div>
                <div className="vb-ai-header-title">
                  <strong>VibeAI</strong>
                  <span className="vb-ai-live-dot" title={aiStatus.externalAiConfigured ? `AI: ${aiStatus.provider}` : 'Conversational AI Ready'} />
                </div>
                <span className="vb-ai-header-sub">
                  {language === 'hi'
                    ? 'स्मार्ट बातचीत • हिंदी व English'
                    : user ? `Hi ${user.username} • Conversational AI` : 'Conversational AI • EN / Hinglish / हिं'}
                </span>
              </div>
            </div>

            <div className="vb-ai-header-tools">
              <div className="vb-ai-lang-pill" role="group" aria-label="Chat language mode">
                {[
                  { key: 'auto', label: 'Auto' },
                  { key: 'en', label: 'EN' },
                  { key: 'hi', label: 'हिं' }
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={language === opt.key ? 'is-active' : ''}
                    onClick={() => switchLanguage(opt.key)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="vb-ai-icon-btn"
                onClick={startNewChat}
                title="New Chat"
                aria-label="Start new conversation"
              >
                <SquarePen size={15} />
              </button>

              <button
                type="button"
                className={`vb-ai-icon-btn ${showHistory ? 'is-on' : ''}`}
                onClick={() => setShowHistory((v) => !v)}
                title="Conversation History"
                aria-label="Toggle conversation history"
              >
                <History size={15} />
              </button>

              {ttsSupported && (
                <button
                  type="button"
                  className={`vb-ai-icon-btn ${autoSpeak ? 'is-on' : ''}`}
                  onClick={() => {
                    if (autoSpeak && window.speechSynthesis) window.speechSynthesis.cancel();
                    setAutoSpeak((v) => !v);
                  }}
                  title={autoSpeak ? 'Mute auto voice replies' : 'Auto read replies aloud'}
                  aria-label="Toggle text to speech"
                >
                  {autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>
              )}

              <button
                type="button"
                className="vb-ai-icon-btn vb-ai-expand-btn"
                onClick={() => setIsExpanded((v) => !v)}
                title={isExpanded ? 'Compact view' : 'Wide view'}
                aria-label="Toggle wide chat window"
              >
                {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>

              <button
                type="button"
                className="vb-ai-icon-btn"
                onClick={clearCurrentChat}
                title="Clear Chat"
                aria-label="Clear current chat"
              >
                <Trash2 size={15} />
              </button>

              <button
                type="button"
                className="vb-ai-icon-btn vb-ai-close-btn"
                onClick={() => setIsOpen(false)}
                title="Close assistant"
                aria-label="Close AI Assistant"
              >
                <X size={16} />
              </button>
            </div>
          </header>

          {/* Conversation History Panel */}
          {showHistory && (
            <div className="vb-ai-history-panel">
              <div className="vb-ai-history-head">
                <strong>Recent Conversations</strong>
                <button type="button" onClick={startNewChat}>
                  <SquarePen size={13} /> New Chat
                </button>
              </div>
              {sessions.length === 0 ? (
                <p className="vb-ai-history-empty">No past conversations yet — start chatting below!</p>
              ) : (
                <div className="vb-ai-history-list">
                  {sessions.map((sess) => (
                    <div
                      key={sess.id}
                      className={`vb-ai-history-item ${sess.id === sessionId ? 'is-current' : ''}`}
                      onClick={() => loadSession(sess)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter') loadSession(sess); }}
                    >
                      <MessageSquare size={14} />
                      <div className="vb-ai-history-meta">
                        <strong>{sess.title}</strong>
                        <span>
                          {new Date(sess.updatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} • {sess.messages?.length || 1} msgs
                        </span>
                      </div>
                      <button
                        type="button"
                        className="vb-ai-history-del"
                        onClick={(ev) => deleteSession(ev, sess.id)}
                        aria-label="Delete conversation"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Optional Compare Selection Bar */}
          {compareBasket.length > 0 && (
            <div className="vb-ai-compare-bar">
              <span>
                <Scale size={14} />
                {compareBasket.length}/3 {language === 'hi' ? 'तुलना के लिए चुने गए' : 'selected for comparison'}
              </span>
              <div className="vb-ai-compare-bar-btns">
                <button type="button" className="vb-ai-clear-cmp" onClick={() => setCompareBasket([])}>
                  Clear
                </button>
                <button
                  type="button"
                  className="vb-ai-run-cmp"
                  disabled={compareBasket.length < 2 || isLoading}
                  onClick={triggerSelectedComparison}
                >
                  Compare Now
                </button>
              </div>
            </div>
          )}

          {/* Message Stream */}
          <div className="vb-ai-messages">
            {messages.map((msg, mIdx) => {
              const isStreamingThis = msg.id === streamingMsgId;
              const visibleText = isStreamingThis ? msg.text.slice(0, streamCharCount) : msg.text;
              const isFinishedRevealing = !isStreamingThis;
              const isLastBot = msg.role === 'assistant' && mIdx === messages.length - 1;

              return (
                <div key={msg.id} className={`vb-ai-msg vb-ai-msg--${msg.role}`}>
                  <div className="vb-ai-bubble">
                    <div className="vb-ai-bubble-top">
                      <p>
                        {renderFormattedText(visibleText)}
                        {isStreamingThis && <span className="vb-ai-stream-cursor" aria-hidden="true" />}
                      </p>
                    </div>

                    {/* Product Discovery / Recommendation Cards */}
                    {isFinishedRevealing && Array.isArray(msg.products) && msg.products.length > 0 && !msg.comparison && !msg.pendingAction && (
                      <div className="vb-ai-prod-grid">
                        {msg.products.map((p) => {
                          const wished = isInWishlist(p.id);
                          const cmpSelected = compareBasket.some((c) => c.id === p.id);
                          const outOfStock = (p.stock ?? 0) <= 0;
                          return (
                            <div key={p.id} className="vb-ai-prod-card">
                              <div className="vb-ai-prod-thumb" onClick={() => openProductPage(p)}>
                                <img
                                  src={p.imageDefault || '/images/placeholder-product.svg'}
                                  alt={p.title}
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.src = '/images/placeholder-product.svg';
                                  }}
                                />
                                {p.discountPercent > 0 && (
                                  <span className="vb-ai-prod-disc">-{p.discountPercent}%</span>
                                )}
                              </div>
                              <div className="vb-ai-prod-body">
                                <span className="vb-ai-prod-brand">{p.brand}</span>
                                <h4 onClick={() => openProductPage(p)}>{p.title}</h4>
                                <div className="vb-ai-prod-meta">
                                  <span className="vb-ai-prod-rating">
                                    <Star size={11} fill="currentColor" /> {Number(p.rating || 4.5).toFixed(1)}
                                  </span>
                                  <span className={`vb-ai-prod-stock ${outOfStock ? 'is-out' : ''}`}>
                                    {outOfStock ? 'Out of Stock' : 'In Stock'}
                                  </span>
                                </div>
                                <div className="vb-ai-prod-price-row">
                                  <strong>{formatINRPrice(p.price)}</strong>
                                  {p.originalPrice > p.price && (
                                    <span>{formatINRPrice(p.originalPrice)}</span>
                                  )}
                                </div>
                                <div className="vb-ai-prod-btns">
                                  <button
                                    type="button"
                                    className="vb-ai-cart-btn"
                                    disabled={outOfStock}
                                    onClick={() => queueQuickCartConfirmation(p)}
                                  >
                                    <ShoppingBag size={12} /> Add
                                  </button>
                                  <button
                                    type="button"
                                    className={`vb-ai-wish-btn ${wished ? 'is-wished' : ''}`}
                                    onClick={() => toggleWishlist(p)}
                                    aria-label="Save to wishlist"
                                    title={wished ? 'In Wishlist' : 'Save to Wishlist'}
                                  >
                                    <Heart size={12} fill={wished ? 'currentColor' : 'none'} />
                                  </button>
                                  <button
                                    type="button"
                                    className={`vb-ai-cmp-btn ${cmpSelected ? 'is-picked' : ''}`}
                                    onClick={() => toggleCompareCandidate(p)}
                                    aria-label="Compare product"
                                    title={cmpSelected ? 'Selected to compare' : 'Select to compare'}
                                  >
                                    <Scale size={12} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Product Comparison Matrix */}
                    {isFinishedRevealing && msg.comparison && Array.isArray(msg.comparison.products) && (
                      <div className="vb-ai-compare-card">
                        <div className="vb-ai-compare-scroll">
                          <table>
                            <thead>
                              <tr>
                                <th>Spec</th>
                                {msg.comparison.products.map((cp) => (
                                  <th key={cp.id}>
                                    <button type="button" className="vb-ai-cmp-prod-head" onClick={() => openProductPage(cp)}>
                                      <img
                                        src={cp.imageDefault || '/images/placeholder-product.svg'}
                                        alt={cp.title}
                                        onError={(e) => { e.currentTarget.src = '/images/placeholder-product.svg'; }}
                                      />
                                      <span>{cp.title}</span>
                                    </button>
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {msg.comparison.rows.map((row) => (
                                <tr key={row.label}>
                                  <td>{row.label}</td>
                                  {row.values.map((val, vi) => (
                                    <td key={vi}>{val}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Pending Cart / Wishlist Confirmation Card */}
                    {isFinishedRevealing && msg.pendingAction && !msg.pendingActionResolved && (
                      <div className="vb-ai-confirm-card">
                        {msg.pendingAction.product && (
                          <div className="vb-ai-confirm-prod">
                            <img
                              src={msg.pendingAction.product.imageDefault || '/images/placeholder-product.svg'}
                              alt={msg.pendingAction.product.title}
                              onError={(e) => { e.currentTarget.src = '/images/placeholder-product.svg'; }}
                            />
                            <div>
                              <strong>{msg.pendingAction.product.title}</strong>
                              <span>{formatINRPrice(msg.pendingAction.product.price)} • {msg.pendingAction.product.brand}</span>
                            </div>
                          </div>
                        )}
                        <div className="vb-ai-confirm-btns">
                          <button
                            type="button"
                            className="vb-ai-confirm-yes"
                            onClick={() => handleConfirmCardAction(msg.id, msg.pendingAction, true)}
                          >
                            <Check size={14} /> Confirm
                          </button>
                          <button
                            type="button"
                            className="vb-ai-confirm-no"
                            onClick={() => handleConfirmCardAction(msg.id, msg.pendingAction, false)}
                          >
                            <X size={14} /> Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Real Authenticated Order Status Cards */}
                    {isFinishedRevealing && Array.isArray(msg.orders) && msg.orders.length > 0 && (
                      <div className="vb-ai-orders-stack">
                        {msg.orders.map((ord) => (
                          <div key={ord.id} className="vb-ai-order-card">
                            <div className="vb-ai-order-top">
                              <code>#{ord.id}</code>
                              <span className={`vb-ai-order-pill is-${String(ord.orderStatus).toLowerCase()}`}>
                                {ord.orderStatus}
                              </span>
                            </div>
                            <div className="vb-ai-order-meta">
                              <span>{formatINRPrice(ord.totalAmount)} • {ord.paymentStatus}</span>
                              <span>
                                {new Date(ord.createdAt).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric'
                                })}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Navigation Actions */}
                    {isFinishedRevealing && Array.isArray(msg.actions) && msg.actions.length > 0 && (
                      <div className="vb-ai-action-row">
                        {msg.actions.map((act, ai) => (
                          <button
                            key={ai}
                            type="button"
                            className={`vb-ai-action-btn ${act.type === 'OPEN_LOGIN' ? 'is-primary' : ''}`}
                            onClick={() => handleActionButton(act)}
                          >
                            {act.type === 'OPEN_LOGIN' ? <LogIn size={13} /> : act.type === 'OPEN_ORDERS' ? <Package size={13} /> : act.type === 'OPEN_SUPPORT' ? <HelpCircle size={13} /> : <ArrowUpRight size={13} />}
                            <span>{act.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* ChatGPT-style Message Controls: Copy, Listen, Regenerate */}
                    {msg.role === 'assistant' && isFinishedRevealing && !msg.isWelcome && (
                      <div className="vb-ai-msg-toolbar">
                        <button
                          type="button"
                          className={`vb-ai-tool-btn ${copiedId === msg.id ? 'is-copied' : ''}`}
                          onClick={() => copyMessageText(msg)}
                          aria-label="Copy response"
                        >
                          {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        {ttsSupported && (
                          <button
                            type="button"
                            className={`vb-ai-tool-btn ${speakingId === msg.id ? 'is-speaking' : ''}`}
                            onClick={() => speakText(msg.text, msg.language, msg.id)}
                            aria-label="Read response aloud"
                          >
                            <Volume2 size={12} />
                            <span>{speakingId === msg.id ? 'Stop' : 'Listen'}</span>
                          </button>
                        )}

                        {isLastBot && !isLoading && (
                          <button
                            type="button"
                            className="vb-ai-tool-btn"
                            onClick={() => regenerateLastResponse(msg)}
                            aria-label="Regenerate response"
                          >
                            <RefreshCw size={12} />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Follow-up Suggestion Chips */}
                  {isLastBot && isFinishedRevealing && Array.isArray(msg.followUps) && msg.followUps.length > 0 && !isLoading && (
                    <div className="vb-ai-chips">
                      {msg.followUps.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          className="vb-ai-chip"
                          onClick={() => sendMessage(chip)}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {isLoading && (
              <div className="vb-ai-msg vb-ai-msg--assistant">
                <div className="vb-ai-bubble vb-ai-typing-bubble">
                  <div className="vb-ai-typing" aria-label="VibeAI is typing">
                    <span /><span /><span />
                  </div>
                  <small>{language === 'hi' ? 'सोच रहा है...' : 'VibeAI is thinking...'}</small>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {errorBanner && (
            <div className="vb-ai-error-bar" role="alert">
              <span>{errorBanner}</span>
              <button type="button" onClick={() => setErrorBanner('')} aria-label="Dismiss error">
                <X size={13} />
              </button>
            </div>
          )}

          {/* Input Bar */}
          <form
            className="vb-ai-input-form"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <button
              type="button"
              className={`vb-ai-mic-btn ${isListening ? 'is-listening' : ''}`}
              onClick={toggleVoiceInput}
              title={isListening ? 'Stop voice input' : 'Voice chat'}
              aria-label="Voice input"
            >
              {isListening ? <MicOff size={17} /> : <Mic size={17} />}
            </button>

            <input
              ref={inputRef}
              type="text"
              maxLength={500}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                isListening
                  ? (language === 'hi' ? 'सुन रहा हूं...' : 'Listening...')
                  : (language === 'hi' ? 'कुछ भी पूछें — बातचीत या शॉपिंग...' : 'Message VibeAI (English, Hinglish, Hindi)...')
              }
              aria-label="Message VibeAI Assistant"
            />

            <button
              type="submit"
              className="vb-ai-send-btn"
              disabled={!inputValue.trim() || isLoading}
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          </form>

          <div className="vb-ai-foot-note">
            <ShieldCheck size={12} />
            <span>
              {language === 'hi'
                ? 'रियल डेटाबेस मूल्य और सुरक्षित ऑर्डर एक्सेस'
                : 'Natural AI conversation + live VibeBazzar database accuracy'}
            </span>
          </div>
        </aside>
      )}
    </>
  );
};
