import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  History,
  LogOut,
  MessageSquarePlus,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthModal';
import { DishCard, RestaurantChip } from './components/DishCard';
import { GroupOrderModal } from './components/GroupOrderModal';
import { LiveCart } from './components/LiveCart';
import { OrderTrackingCard } from './components/OrderTrackingCard';
import { ProfileModal } from './components/ProfileModal';
import { ToolTracePanel } from './components/ToolTrace';
import { Badge, Button } from './components/ui/primitives';
import { useVoice } from './hooks/useVoice';
import { api, getStoredToken, setStoredToken } from './services/api';
import {
  CartData,
  ChatMessage,
  ConversationSummary,
  DietPreference,
  DishCardData,
  OrderData,
  OrderPreview,
  RestaurantCardData,
  ToolTrace,
  UserProfile,
} from './types';

function renderBoldText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-semibold text-ink">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

const SUGGESTED_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Bhai ₹300 ke andar kuch spicy veg suggest karo',
  'Order my usual meal',
  'Get me a light Jain lunch',
];

export default function App() {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [sidebarTab, setSidebarTab] = useState<'chats' | 'orders'>('chats');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  const [cart, setCart] = useState<CartData | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [cartBusy, setCartBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [showOrdersDrawer, setShowOrdersDrawer] = useState(false);
  const [initialGroupCode, setInitialGroupCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('group');
    return code ? code.trim().toUpperCase() : null;
  });
  const [suggestionHint, setSuggestionHint] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const voice = useVoice();

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setProfile(null);
    setConversationId(undefined);
    setMessages([]);
    setCart(null);
    setPreview(null);
    setOrders([]);
    setShowCartDrawer(false);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const [prof, c, convs, ord] = await Promise.all([
      api.getProfile(),
      api.getCart(),
      api.listConversations(),
      api.listOrders(),
    ]);
    setProfile(prof);
    setCart(c);
    setConversations(convs.conversations);
    setOrders(ord.orders);
    api
      .getSuggestionContext()
      .then((ctx) => setSuggestionHint(ctx.suggestion_hint))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!token) return;
    refreshWorkspace()
      .then(() => {
        if (initialGroupCode) setShowGroupModal(true);
      })
      .catch(() => handleLogout());
  }, [token, refreshWorkspace, handleLogout, initialGroupCode]);

  // Live SSE order status updates pushed directly into chat & order list
  useEffect(() => {
    if (!token) return;
    const es = new EventSource(api.eventsUrl(token));
    es.addEventListener('order_status', (e) => {
      try {
        const parsed = JSON.parse((e as MessageEvent).data) as { payload: { order: OrderData } };
        const updated = parsed.payload.order;
        if (!updated) return;
        setOrders((prev) => {
          const exists = prev.some((o) => o.order_id === updated.order_id);
          return exists
            ? prev.map((o) => (o.order_id === updated.order_id ? updated : o))
            : [updated, ...prev];
        });
        setMessages((prev) =>
          prev.map((m) => (m.order?.order_id === updated.order_id ? { ...m, order: updated } : m))
        );
      } catch {
        // Ignore malformed SSE event
      }
    });
    return () => es.close();
  }, [token]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || streaming) return;
    setInput('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const assistantId = `a_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', content: '', traces: [], createdAt: new Date().toISOString() },
    ]);
    setStreaming(true);

    try {
      await api.streamChat(text, conversationId, {
        onTrace: (trace: ToolTrace) => {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== assistantId) return m;
              const existing = (m.traces || []).findIndex((t) => t.id === trace.id);
              const nextTraces = [...(m.traces || [])];
              if (existing >= 0) nextTraces[existing] = trace;
              else nextTraces.push(trace);
              return { ...m, traces: nextTraces };
            })
          );
        },
        onToken: (chunk) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m))
          );
        },
        onDone: (payload) => {
          const cid = String(payload.conversation_id || '');
          if (cid) setConversationId(cid);
          const reply = String(payload.reply || '');
          const prevData = (payload.preview as OrderPreview | null) ?? null;
          const ordData = (payload.order as OrderData | null) ?? null;
          if (prevData) setPreview(prevData);
          if (ordData) {
            setPreview(null);
            setOrders((prev) => [ordData, ...prev.filter((o) => o.order_id !== ordData.order_id)]);
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: reply,
                    actionCategory: payload.action_category as 'ACT' | 'ASK' | 'CONFIRM',
                    traces: (payload.traces as ToolTrace[]) || m.traces,
                    restaurants: (payload.restaurants as RestaurantCardData[]) || [],
                    dishes: (payload.dishes as DishCardData[]) || [],
                    preview: prevData,
                    order: ordData,
                    provider: String(payload.provider || ''),
                  }
                : m
            )
          );
          void api.getCart().then(setCart);
          void api.listConversations().then((r) => setConversations(r.conversations));
          voice.speak(reply);
        },
        onError: (msg) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: `Error: ${msg}` } : m))
          );
        },
      });
    } finally {
      setStreaming(false);
    }
  };

  const handleAddDish = async (dishId: string) => {
    setCartBusy(true);
    try {
      const updated = await api.addToCart(dishId, 1, false);
      setCart(updated);
      setPreview(null);
      showToast('Added to cart & safety verified');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Blocked by safety check');
    } finally {
      setCartBusy(false);
    }
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    setCartBusy(true);
    try {
      const updated = await api.updateCartItem(dishId, qty);
      setCart(updated);
      setPreview(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update quantity');
    } finally {
      setCartBusy(false);
    }
  };

  const handleRemove = async (dishId: string) => {
    setCartBusy(true);
    try {
      const updated = await api.removeCartItem(dishId);
      setCart(updated);
      setPreview(null);
    } finally {
      setCartBusy(false);
    }
  };

  const handlePreview = async () => {
    setCartBusy(true);
    try {
      const prev = await api.previewOrder();
      setPreview(prev);
      showToast('Confirmation preview generated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setCartBusy(false);
    }
  };

  const handlePlaceOrder = async (confirmationId: string, confirmHighValue: boolean) => {
    setCartBusy(true);
    try {
      const placed = await api.placeOrder(confirmationId, confirmHighValue);
      setPreview(null);
      setShowCartDrawer(false);
      setOrders((prev) => [placed, ...prev]);
      const freshCart = await api.getCart();
      setCart(freshCart);
      setMessages((prev) => [
        ...prev,
        {
          id: `ord_${Date.now()}`,
          role: 'assistant',
          content: `Order **#${placed.order_id.slice(-10)}** placed from **${placed.restaurant.name}**! Live status updates are active.`,
          order: placed,
          createdAt: new Date().toISOString(),
        },
      ]);
      showToast('Order placed successfully!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order placement blocked');
    } finally {
      setCartBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const cancelled = await api.cancelOrder(orderId, 'Cancelled by user');
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? cancelled : o)));
      showToast('Order cancelled');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cancellation not permitted');
    }
  };

  const refreshOrders = async () => {
    const ord = await api.listOrders();
    setOrders(ord.orders);
    showToast('Order statuses refreshed');
  };

  const loadConversation = async (id: string) => {
    const conv = await api.getConversation(id);
    setConversationId(conv.id);
    setMessages(
      conv.messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          actionCategory: m.metadata?.action_category as 'ACT' | 'ASK' | 'CONFIRM' | undefined,
          traces: m.metadata?.traces as ToolTrace[] | undefined,
          restaurants: m.metadata?.restaurants as RestaurantCardData[] | undefined,
          dishes: m.metadata?.dishes as DishCardData[] | undefined,
          order: m.metadata?.order as OrderData | undefined,
          createdAt: m.created_at,
        }))
    );
  };

  if (!token || !profile) {
    return (
      <AuthScreen
        error={authError}
        loading={authLoading}
        onLogin={async (email, password) => {
          setAuthLoading(true);
          setAuthError(null);
          try {
            const res = await api.login(email, password);
            setStoredToken(res.token);
            setToken(res.token);
          } catch (e) {
            setAuthError(e instanceof Error ? e.message : 'Login failed');
          } finally {
            setAuthLoading(false);
          }
        }}
        onSignup={async (payload) => {
          setAuthLoading(true);
          setAuthError(null);
          try {
            const res = await api.signup(payload);
            setStoredToken(res.token);
            setToken(res.token);
          } catch (e) {
            setAuthError(e instanceof Error ? e.message : 'Signup failed');
          } finally {
            setAuthLoading(false);
          }
        }}
        onQuickDemo={async (payload: { diet: DietPreference; allergens: string[]; city: string; budget?: number }) => {
          setAuthLoading(true);
          setAuthError(null);
          try {
            const res = await api.createDemoSession(payload);
            setStoredToken(res.token);
            setToken(res.token);
          } catch (e) {
            setAuthError(e instanceof Error ? e.message : 'Failed to create session');
          } finally {
            setAuthLoading(false);
          }
        }}
      />
    );
  }

  return (
    <div className="grid h-full grid-cols-1 bg-canvas lg:grid-cols-[260px_1fr_340px]">
      {/* LEFT SIDEBAR */}
      <aside className="hidden h-full flex-col border-r border-ink/10 bg-white lg:flex">
        <div className="flex items-center gap-2.5 border-b border-ink/10 px-4 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="font-display text-sm font-bold text-ink">BuildTwiggy Genie</h1>
            <p className="text-[11px] text-ink-subtle">Order food via AI &amp; MCP</p>
          </div>
        </div>

        <div className="p-3">
          <Button
            className="w-full"
            variant="outline"
            onClick={() => {
              setConversationId(undefined);
              setMessages([]);
            }}
          >
            <MessageSquarePlus className="h-4 w-4" /> New Conversation
          </Button>
        </div>

        <div className="mx-3 mb-2 grid grid-cols-2 rounded-xl bg-canvas p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setSidebarTab('chats')}
            className={`rounded-lg py-1.5 ${sidebarTab === 'chats' ? 'bg-white text-ink shadow-sm' : 'text-ink-muted'}`}
          >
            Chats
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('orders')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 ${
              sidebarTab === 'orders' ? 'bg-white text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            <History className="h-3 w-3" /> Orders ({orders.length})
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-3">
          {sidebarTab === 'chats' ? (
            <ul className="space-y-1">
              {conversations.length === 0 ? (
                <li className="px-2 py-4 text-center text-xs text-ink-subtle">No recent chats yet.</li>
              ) : (
                conversations.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => void loadConversation(c.id)}
                      className={`w-full rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        conversationId === c.id
                          ? 'bg-brand-soft font-semibold text-brand-deep'
                          : 'text-ink-muted hover:bg-canvas hover:text-ink'
                      }`}
                    >
                      <p className="truncate">{c.title}</p>
                    </button>
                  </li>
                ))
              )}
            </ul>
          ) : (
            <div className="space-y-2.5">
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => void refreshOrders()}>
                  <RefreshCw className="h-3 w-3" /> Refresh
                </Button>
              </div>
              {orders.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-ink-subtle">No orders placed yet.</p>
              ) : (
                orders.map((o) => (
                  <OrderTrackingCard key={o.order_id} order={o} onCancel={(id) => void handleCancelOrder(id)} />
                ))
              )}
            </div>
          )}
        </div>

        <div className="border-t border-ink/10 p-3">
          <div className="mb-2.5 rounded-xl bg-canvas p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Active Guardrails</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <Badge variant={profile.diet === 'jain' ? 'jain' : profile.diet === 'veg' ? 'veg' : 'neutral'}>
                {profile.diet}
              </Badge>
              <Badge>{profile.city}</Badge>
              {profile.budget && <Badge>≤ ₹{profile.budget}</Badge>}
              {profile.allergens.map((a) => (
                <Badge key={a} variant="danger">no {a}</Badge>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" className="flex-1 justify-start" onClick={() => setShowProfileModal(true)}>
              <Settings className="h-3.5 w-3.5" /> Profile
            </Button>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" /> Logout
            </Button>
          </div>
        </div>
      </aside>

      {/* CENTER CHAT */}
      <main className="flex h-full min-h-0 flex-col bg-canvas">
        <header className="flex items-center justify-between gap-2 border-b border-ink/10 bg-white/80 px-4 py-3 backdrop-blur sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-display text-sm font-bold text-ink lg:hidden">BuildTwiggy Genie</span>
            <Badge variant="brand" className="hidden sm:inline-flex">MCP Streamable HTTP • /mcp</Badge>
            <span className="hidden text-xs text-ink-subtle sm:inline">
              {profile.city} • {profile.diet}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setConversationId(undefined);
                setMessages([]);
                setPreview(null);
              }}
              title="New conversation"
              aria-label="New conversation"
              className="rounded-lg p-1.5 text-ink-muted hover:bg-canvas hover:text-ink lg:hidden"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => voice.setTtsEnabled((v) => !v)}
              title="Toggle voice readback"
              className={`rounded-lg p-1.5 transition-colors ${
                voice.ttsEnabled ? 'bg-brand-soft text-brand' : 'text-ink-muted hover:bg-canvas'
              }`}
            >
              {voice.ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowOrdersDrawer(true);
                void api.listOrders().then((r) => setOrders(r.orders)).catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
              title="Order history"
            >
              <History className="h-3.5 w-3.5 text-brand" />
              <span className="hidden sm:inline">Orders</span>
              <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-deep">
                {orders.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowCartDrawer(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-canvas lg:hidden"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-brand" />
              <span>{cart?.item_count ?? 0}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-canvas lg:hidden"
              aria-label="Edit profile"
            >
              <Settings className="h-4 w-4" />
            </button>
            <Button variant="outline" size="sm" onClick={handleLogout} title="Logout">
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </header>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-6 sm:px-8" aria-live="polite">
          {messages.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center"
            >
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-white shadow-elevated">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-ink">
                What would you like to order?
              </h2>
              {suggestionHint && (
                <div className="mt-3 inline-flex items-center rounded-full border border-brand/20 bg-brand-soft/70 px-3.5 py-1.5 text-xs font-medium text-brand-deep">
                  {suggestionHint}
                </div>
              )}
              <p className="mt-2 max-w-md text-sm text-ink-muted">
                Order in English, Hinglish, or voice. Every dish is validated server-side against your{' '}
                <strong>{profile.diet}</strong> diet
                {profile.allergens.length > 0 ? ` and ${profile.allergens.join(', ')} exclusions` : ''}.
              </p>

              <div className="mt-7 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void handleSend(p)}
                    className="rounded-2xl border border-ink/10 bg-white px-4 py-3 text-left text-xs font-medium text-ink shadow-card transition-all hover:border-brand/40 hover:shadow-elevated"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </motion.div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[92%] sm:max-w-[85%] ${m.role === 'user' ? 'items-end' : 'w-full'}`}>
                    {m.role === 'assistant' && m.traces && m.traces.length > 0 && (
                      <ToolTracePanel traces={m.traces} />
                    )}
                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                        m.role === 'user'
                          ? 'bg-ink text-white'
                          : 'border border-ink/10 bg-white text-ink shadow-card'
                      }`}
                    >
                      {m.role === 'assistant' && m.actionCategory && (
                        <div className="mb-1.5 flex items-center gap-2">
                          <Badge
                            variant={
                              m.actionCategory === 'CONFIRM'
                                ? 'brand'
                                : m.actionCategory === 'ASK'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {m.actionCategory}
                          </Badge>
                          {m.provider && (
                            <span className="font-mono text-[10px] text-ink-subtle">{m.provider}</span>
                          )}
                        </div>
                      )}
                      {renderBoldText(m.content || (streaming ? 'Thinking…' : ''))}

                      {m.role === 'assistant' &&
                        preview &&
                        m.preview?.confirmation_id === preview.confirmation_id &&
                        !preview.requires_high_value_confirmation && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              disabled={cartBusy}
                              onClick={() => void handlePlaceOrder(preview.confirmation_id, false)}
                            >
                              Yes, confirm &amp; place order • ₹{preview.total.toFixed(2)}
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setShowCartDrawer(true)}>
                              View Cart
                            </Button>
                          </div>
                        )}
                    </div>

                    {m.role === 'assistant' && m.restaurants && m.restaurants.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {m.restaurants.slice(0, 4).map((r) => (
                          <RestaurantChip key={r.id} restaurant={r} />
                        ))}
                      </div>
                    )}

                    {m.role === 'assistant' && m.dishes && m.dishes.length > 0 && (
                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {m.dishes.slice(0, 4).map((d) => (
                          <DishCard key={d.id} dish={d} onAdd={(id) => void handleAddDish(id)} adding={cartBusy} />
                        ))}
                      </div>
                    )}

                    {m.role === 'assistant' && m.order && (
                      <div className="mt-3">
                        <OrderTrackingCard order={m.order} onCancel={(id) => void handleCancelOrder(id)} />
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        <div className="border-t border-ink/10 bg-white/90 px-4 py-3 backdrop-blur sm:px-8">
          <form
            className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-ink/15 bg-white p-1.5 shadow-card focus-within:border-brand/50"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
          >
            {voice.supported && (
              <button
                type="button"
                onClick={() =>
                  voice.listening
                    ? voice.stopListening()
                    : voice.startListening((transcript) => {
                        setInput(transcript);
                        void handleSend(transcript);
                      })
                }
                aria-label={voice.listening ? 'Stop voice input' : 'Start voice input'}
                className={`rounded-xl p-2 transition-colors ${
                  voice.listening ? 'bg-rose-500 text-white' : 'text-ink-muted hover:bg-canvas'
                }`}
              >
                {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Ask Genie… e.g. "Spicy veg under ₹300" or "Yes, confirm"'
              className="flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-subtle"
              disabled={streaming}
            />
            <Button type="submit" size="icon" disabled={streaming || !input.trim()} aria-label="Send message">
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </main>

      {/* RIGHT LIVE CART (Desktop) */}
      <div className="hidden h-full lg:block">
        <LiveCart
          cart={cart}
          preview={preview}
          busy={cartBusy}
          onUpdateQty={(id, q) => void handleUpdateQty(id, q)}
          onRemove={(id) => void handleRemove(id)}
          onClear={() => {
            void api.clearCart().then((c) => {
              setCart(c);
              setPreview(null);
            });
          }}
          onPreview={() => void handlePreview()}
          onConfirmPlace={(cid, hv) => void handlePlaceOrder(cid, hv)}
          onOpenGroupOrder={() => setShowGroupModal(true)}
        />
      </div>

      {/* ORDER HISTORY DRAWER */}
      {showOrdersDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Order History"
            className="flex h-full w-full max-w-md flex-col bg-white shadow-elevated"
          >
            <div className="flex items-center justify-between border-b border-ink/10 px-5 py-4">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-brand" />
                <h2 className="font-display text-base font-bold text-ink">
                  Order History ({orders.length})
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => void refreshOrders()}>
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </Button>
                <button
                  type="button"
                  onClick={() => setShowOrdersDrawer(false)}
                  aria-label="Close order history"
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-canvas"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto bg-canvas/50 p-4">
              {orders.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <History className="mb-2 h-6 w-6 text-ink-subtle" />
                  <p className="text-sm font-semibold text-ink">No orders yet</p>
                  <p className="mt-1 max-w-xs text-xs text-ink-muted">
                    Once you confirm and place an order, it will appear here with live status tracking and the 2-minute cancel timer.
                  </p>
                </div>
              ) : (
                orders.map((o) => (
                  <OrderTrackingCard
                    key={o.order_id}
                    order={o}
                    onCancel={(id) => void handleCancelOrder(id)}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MOBILE/TABLET CART DRAWER */}
      {showCartDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm lg:hidden">
          <div className="relative h-full w-full max-w-sm bg-white shadow-elevated">
            <button
              type="button"
              onClick={() => setShowCartDrawer(false)}
              aria-label="Close cart"
              className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-ink-muted hover:bg-canvas"
            >
              <X className="h-4 w-4" />
            </button>
            <LiveCart
              cart={cart}
              preview={preview}
              busy={cartBusy}
              onUpdateQty={(id, q) => void handleUpdateQty(id, q)}
              onRemove={(id) => void handleRemove(id)}
              onClear={() => {
                void api.clearCart().then((c) => {
                  setCart(c);
                  setPreview(null);
                });
              }}
              onPreview={() => void handlePreview()}
              onConfirmPlace={(cid, hv) => void handlePlaceOrder(cid, hv)}
              onOpenGroupOrder={() => setShowGroupModal(true)}
            />
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-medium text-white shadow-elevated"
        >
          {toast}
        </div>
      )}

      {showProfileModal && (
        <ProfileModal
          profile={profile}
          onClose={() => setShowProfileModal(false)}
          onSave={async (patch) => {
            const updated = await api.updateProfile(patch);
            setProfile(updated);
            setPreview(null);
            const c = await api.getCart();
            setCart(c);
            showToast('Preferences saved');
          }}
        />
      )}

      {showGroupModal && (
        <GroupOrderModal
          restaurantId={cart?.restaurant?.id || null}
          restaurantName={cart?.restaurant?.name || null}
          initialShareCode={initialGroupCode}
          onClose={() => {
            setShowGroupModal(false);
            setInitialGroupCode(null);
            if (window.location.search.includes('group=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
        />
      )}
    </div>
  );
}
