"use client";
import { useRef, useState, useEffect, type FormEvent } from "react";
import {
  Menu,
  ShoppingBag,
  MessageCirclePlus,
  MapPin,
  Clock3,
  ArrowUp,
  Minus,
  Plus,
  Trash2,
  KeyRound,
  ReceiptText,
  SlidersHorizontal,
  LogOut,
  X,
  Square,
  Search,
  Sparkles,
  MessagesSquare,
  Mic,
} from "lucide-react";
import { usePlayback } from "./speech";
import { Account, Brand, Bowl, api, Keys } from "./controls";
import type { Identity } from "../../../packages/db/auth";
import type {
  Action,
  Message,
  Option,
  publicState,
} from "../../server/src/genie/state";
import type { output } from "../../server/src/mcp/contracts";
import type { z } from "zod";
type Cart = z.output<typeof output.view_cart>;
type Order = z.output<typeof output.track_order>;
type Chat = ReturnType<typeof publicState> & { history: Message[] };
type Index = {
  threads: { id: string; title: string }[];
  endpoint: string;
  configured: boolean;
};
type Trace = {
  name: string;
  input: object;
  summary: string;
  ms: number;
  ok: boolean;
};
const price = (n: number) => "₹" + n.toLocaleString("en-IN");
function TraceList({ items }: { items: unknown[] }) {
  return (
    <>
      {items.map((item, i) => {
        const t = item as Trace;
        return (
          <details key={i}>
            <summary>
              {t.ok ? "✓" : "!"} {t.name.replaceAll("_", " ")} · {t.summary}
            </summary>
            <code>
              {t.name} · {t.ms} ms · {JSON.stringify(t.input)}
            </code>
          </details>
        );
      })}
    </>
  );
}
function Tracking({ id, cancel }: { id: string; cancel: () => void }) {
  const card = useRef<HTMLElement>(null);
  const [order, set] = useState<Order>(),
    [error, fail] = useState("");
  useEffect(() => {
    const stream = new EventSource("/api/genie/track/" + id);
    stream.onmessage = (e) => {
      const o: Order = JSON.parse(e.data);
      set(o);
      fail("");
      if (["DELIVERED", "CANCELLED"].includes(o.status)) stream.close();
    };
    stream.onerror = () => fail("Reconnecting…");
    stream.addEventListener("unavailable", () => {
      fail("Tracking unavailable. Reopen Orders to retry.");
      stream.close();
    });
    return () => stream.close();
  }, [id]);
  // Reveal the first snapshot once. Later SSE events must not move the reader.
  const ready = !!order;
  useEffect(() => {
    if (ready) card.current?.scrollIntoView({ block: "nearest" });
  }, [ready]);
  return (
    <section ref={card} className="card">
      <small>LIVE ORDER · SIMULATION</small>
      {order && (
        <>
          <h3>{order.restaurant_name}</h3>
          <b>{order.status.replaceAll("_", " ")}</b>
          {order.status !== "CANCELLED" && (
            <progress
              aria-label="Delivery progress"
              max={100}
              value={order.progress_percent}
            />
          )}
          <ol className="timeline" aria-label="Order timeline">
            {order.history.map((h) => (
              <li key={h.status}>
                {h.status.replaceAll("_", " ").toLowerCase()}{" "}
                <time dateTime={h.created_at}>
                  {new Date(h.created_at).toLocaleTimeString("en-IN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </time>
              </li>
            ))}
          </ol>
          <p>
            Estimated delivery {order.estimated_delivery_minutes} min ·{" "}
            {price(order.total)}
          </p>
          {order.cancellable && (
            <button onClick={() => confirm("Cancel this order?") && cancel()}>
              Cancel order
            </button>
          )}
        </>
      )}
      {error}
    </section>
  );
}
export default function Page() {
  const [profile, user] = useState<Identity | null>(),
    [index, list] = useState<Index>(),
    [chat, load] = useState<Chat>(),
    [id, select] = useState(""),
    [cart, basket] = useState<Cart>(),
    [panel, open] = useState(""),
    [orders, history] = useState<Order[]>([]),
    [selected, track] = useState(""),
    [error, fail] = useState(""),
    [draft, write] = useState(""),
    [busy, wait] = useState(false),
    [partial, delta] = useState(""),
    [steps, trace] = useState<Trace[]>([]),
    [status, working] = useState(""),
    [query, search] = useState(""),
    [now, tick] = useState(Date.now());
  const playback = usePlayback(id);
  const [sending, sent] = useState("");
  const bottom = useRef<HTMLDivElement>(null),
    abort = useRef<AbortController | null>(null);
  async function refresh(current?: string) {
    const [p, i, c] = await Promise.all([
      api<Identity>("profile"),
      api<Index>("genie"),
      api<Cart>("cart"),
    ]);
    user(p);
    list(i);
    basket(c);
    const next = current ?? i.threads[0]?.id;
    if (next) {
      load(await api<Chat>("genie/" + next));
      select(next);
    } else {
      select("");
      load(undefined);
    }
  }
  useEffect(() => {
    refresh().catch(() => user(null));
  }, []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [partial, chat, status, busy]);
  useEffect(() => {
    if (!profile) return;
    const timer = setInterval(() => {
      tick(Date.now());
      if (!busy && !document.hidden)
        api<Cart>("cart")
          .then((v) => {
            if (!abort.current) basket(v);
          })
          .catch(() =>
            fail("Could not refresh the cart. Check your connection."),
          );
    }, 10000);
    return () => clearInterval(timer);
  }, [!!profile, busy]);
  async function navigate(next: string) {
    if (busy) return;
    open("");
    fail("");
    wait(true);
    try {
      write("");
      await refresh(next);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  async function run(a: Action) {
    if (busy || abort.current) return;
    playback.stop();
    sent(a.kind === "chat" ? a.text : "");
    const controller = new AbortController();
    abort.current = controller;
    let completed = false,
      streaming = false;
    open("");
    fail("");
    wait(true);
    working("Connecting");
    trace([]);
    delta("");
    let current = id;
    try {
      if (!current) {
        current = (await api<{ id: string }>("genie", {})).id;
        select(current);
      }
      const r = await fetch("/api/genie/" + current, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(a),
        signal: controller.signal,
      });
      if (!r.ok || !r.body)
        throw Error(
          r.status === 409
            ? "Conversation changed. Review again."
            : "Could not start the turn. Check your session.",
        );
      streaming = true;
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (buffer + value).split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const { type, data } = JSON.parse(line);
          if (type === "delta") delta((p) => p + data);
          if (type === "start") working(data.name.replaceAll("_", " ") + "…");
          if (type === "cart") basket(data);
          if (type === "trace") {
            trace((t) => [...t, data]);
            working("Checking…");
          }
          if (type === "error") {
            delta("");
            fail(data);
          }
          if (type === "done") {
            completed = true;
            working("");
          }
        }
      }
      if (!completed)
        fail("Stream interrupted. Check your cart and orders before retrying.");
    } catch (e) {
      fail(
        controller.signal.aborted
          ? "Stopped. Check the cart before retrying."
          : !streaming || completed
            ? String(e)
            : "Turn interrupted. Check your cart and orders before retrying.",
      );
    } finally {
      try {
        await refresh(current);
      } catch {
        fail("Refresh to reconnect.");
      }
      wait(false);
      delta("");
      trace([]);
      sent("");
      working("");
      abort.current = null;
    }
  }
  if (profile === undefined)
    return (
      <main className="loading">
        <Brand />
      </main>
    );
  if (!profile) return <Account done={() => location.reload()} />;
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  const meal =
    hour < 5
      ? "late-night snacks"
      : hour < 11
        ? "breakfast"
        : hour < 15
          ? "lunch"
          : hour < 18
            ? "snacks"
            : "dinner";
  const pending = chat?.pending;
  const preview = pending?.preview;
  const stale =
    preview &&
    (Date.parse(preview.expires_at) <= now ||
      preview.cart.cart_id !== cart?.cart_id ||
      preview.cart.cart_version !== cart?.cart_version ||
      preview.cart.profile_version !== profile.profile_version);
  const close = (
    <button className="close" aria-label="Close" onClick={() => open("")}>
      <X />
    </button>
  );
  function cards(options: Option[]) {
    return (
      <div className="choices">
        {options.map((d) => (
          <article className="card" key={d.dish_id}>
            <small>
              {d.restaurant} · ★ {d.rating}
            </small>
            <h3>{d.name}</h3>
            <small>
              {d.veg_type} · {d.estimated_delivery_minutes} min · Spice{" "}
              {d.spice_level}/5
            </small>
            <p>
              {d.allergens.length
                ? "Contains " + d.allergens.join(", ")
                : "No listed allergens"}
            </p>
            <div className="row">
              <b>{price(d.price)}</b>
              <button
                disabled={busy}
                onClick={() =>
                  run({ kind: "add", dish_id: d.dish_id, quantity: 1 })
                }
              >
                <Plus />
                Add
              </button>
            </div>
          </article>
        ))}
      </div>
    );
  }
  function send(e: FormEvent) {
    e.preventDefault();
    if (draft.trim() && !busy) {
      run({ kind: "chat", text: draft });
      write("");
    }
  }
  return (
    <main
      className="shell"
      onKeyDown={(e) => {
        if (e.key === "Escape") open("");
      }}
    >
      {panel && (
        <button
          aria-label="Dismiss"
          className="shade"
          onClick={() => open("")}
        />
      )}
      <aside className={"nav " + (panel === "nav" ? "active" : "")}>
        <Brand />
        <button
          className="primary"
          disabled={busy}
          onClick={() => navigate("")}
        >
          <MessageCirclePlus />
          New conversation
        </button>
        <small>RECENT CHATS</small>
        <div className="recent">
          {index?.threads.map((t) => (
            <button
              key={t.id}
              className={t.id === id ? "chosen" : ""}
              onClick={() => navigate(t.id)}
            >
              <MessagesSquare />
              <span>{t.title}</span>
            </button>
          ))}
        </div>
        <button
          onClick={() => {
            open("orders");
            track("");
            api<{ items: Order[] }>("orders")
              .then((o) => history(o.items))
              .catch((e) => fail(String(e)));
          }}
        >
          <ReceiptText />
          Orders
        </button>
        <button onClick={() => open("credentials")}>
          <KeyRound />
          MCP settings
        </button>
        <button onClick={() => open("profile")}>
          <SlidersHorizontal />
          Profile
        </button>
        <button
          onClick={() =>
            api("auth/logout", {})
              .then(() => location.reload())
              .catch((e) => fail(String(e)))
          }
        >
          <LogOut />
          Sign out
        </button>
      </aside>
      <section className="chat">
        <header>
          <button
            className="mobile"
            aria-label="Open navigation"
            onClick={() => open("nav")}
          >
            <Menu />
          </button>
          <button onClick={() => open("profile")}>
            <MapPin />
            {profile.city}
          </button>
          <button
            className="mobile"
            aria-label="Open cart"
            onClick={() => open("cart")}
          >
            <ShoppingBag />
            {price(cart?.total ?? 0)}
          </button>
          <button className="desktop" onClick={() => open("browse")}>
            <Search />
            Browse menu
          </button>
        </header>
        <div className="scroll">
          <div className="inner">
            {!chat?.history.length && !busy && (
              <div className="hero">
                <Bowl />
                <h1>
                  What are you
                  <br />
                  <i>craving today?</i>
                </h1>
                <p>Tell me a dish, a budget, or just a mood.</p>
                <div className="suggest">
                  {[
                    "Spicy veg under ₹300",
                    "Show " + meal + " within 25 minutes",
                    "Order my usual",
                  ].map((t) => (
                    <button key={t} onClick={() => write(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {chat?.history.map(({ role, content }, i) => (
              <section key={i} className={role}>
                {role === "assistant" && (
                  <strong>
                    <Sparkles />
                    Genie
                  </strong>
                )}
                <TraceList items={content.traces ?? []} />
                <p>{content.text}</p>
                {role === "assistant" &&
                  content.text &&
                  playback.controls(
                    i,
                    content.text,
                    i === chat.history.length - 1,
                  )}
                {content.options && cards(content.options)}
              </section>
            ))}
            {busy && sending && <section className="user">{sending}</section>}
            {busy && (
              <div aria-live="polite">
                <TraceList items={steps} />
                <small>{status}</small>
                <p>{partial}</p>
              </div>
            )}
            {!busy && preview && pending && (
              <section className="card preview">
                <small>
                  {stale
                    ? "EXPIRED OR CHANGED"
                    : pending.stage === "extra"
                      ? "HIGH-VALUE APPROVAL"
                      : "REVIEW YOUR ORDER"}
                </small>
                <h2>{preview.cart.restaurant_name}</h2>
                {preview.cart.items.map((d) => (
                  <p key={d.dish_id}>
                    {d.quantity} × {d.name} at {price(d.unit_price)} ·{" "}
                    {price(d.line_total)}
                  </p>
                ))}
                <p>
                  {preview.cart.delivery.address}, {preview.cart.delivery.city}
                </p>
                <p>
                  {preview.estimated_delivery_minutes} min · Budget{" "}
                  {price(
                    Math.min(
                      chat?.rules.budget ?? Infinity,
                      preview.cart.effective_budget,
                    ),
                  )}{" "}
                  · Expires {new Date(preview.expires_at).toLocaleTimeString()}
                </p>
                {pending.stage === "extra" && (
                  <p>
                    This order exceeds ₹2,000. Approve separately to place it.
                  </p>
                )}
                <button
                  className="primary"
                  onClick={() =>
                    run(
                      stale
                        ? { kind: "preview" }
                        : { kind: pending.stage, handle: pending.handle },
                    )
                  }
                >
                  {stale
                    ? "Refresh preview"
                    : pending.stage === "extra"
                      ? "Approve and place"
                      : "Confirm order"}{" "}
                  · {price(preview.total)}
                </button>
              </section>
            )}
            {chat?.order && (
              <Tracking
                key={chat.order}
                id={chat.order}
                cancel={() => run({ kind: "cancel", order_id: chat.order! })}
              />
            )}
            <div ref={bottom} />
          </div>
        </div>
        <footer>
          {error && <p role="alert">{error}</p>}
          {!index?.configured && (
            <small>Gemini offline · Browse the live menu to order</small>
          )}
          <form className="composer" onSubmit={send}>
            <button
              type="button"
              aria-label="Browse menu"
              onClick={() => open("browse")}
            >
              <Search />
            </button>
            <input
              aria-label="Message Genie"
              placeholder="Ask Genie for food…"
              value={draft}
              maxLength={1500}
              onChange={(e) => write(e.target.value)}
            />
            <Voice write={write} fail={fail} stopAudio={playback.stop} />
            {busy ? (
              <button
                type="button"
                aria-label="Stop"
                onClick={() => abort.current?.abort()}
              >
                <Square />
              </button>
            ) : (
              <button
                className="primary"
                aria-label="Send"
                disabled={!draft.trim()}
              >
                <ArrowUp />
              </button>
            )}
          </form>
        </footer>
      </section>
      <aside className={"cart " + (panel === "cart" ? "active" : "")}>
        <div className="row">
          <h2>Your cart</h2>
          {panel === "cart" ? close : <ShoppingBag />}
        </div>
        <div className="lines">
          {!cart?.items.length ? (
            <div className="empty">
              <ShoppingBag size={40} />
              <h3>Nothing in here yet</h3>
              <p>Pick a dish to get started.</p>
              <button onClick={() => open("browse")}>Browse dishes</button>
            </div>
          ) : (
            <>
              <h3>{cart.restaurant_name}</h3>
              {cart.items.map((d) => (
                <section key={d.dish_id}>
                  <div className="row">
                    <b>{d.name}</b>
                    {price(d.line_total)}
                  </div>
                  <div className="row">
                    <div className="step">
                      {[-1, 1].map((n) => (
                        <button
                          key={n}
                          aria-label={
                            n < 0 ? "Decrease quantity" : "Increase quantity"
                          }
                          disabled={busy || d.quantity + n < 1}
                          onClick={() =>
                            run({
                              kind: "set",
                              dish_id: d.dish_id,
                              quantity: d.quantity + n,
                            })
                          }
                        >
                          {n < 0 ? <Minus /> : <Plus />}
                        </button>
                      ))}
                      <span>{d.quantity}</span>
                    </div>
                    <button
                      disabled={busy}
                      aria-label="Remove"
                      onClick={() =>
                        run({ kind: "remove", dish_id: d.dish_id })
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                </section>
              ))}
            </>
          )}
        </div>
        {chat?.exact_total && (
          <div className="row">
            <small>Exact total requested</small>
            {price(chat.exact_total)}
          </div>
        )}
        {cart?.reason && <p>{cart.reason.replaceAll("_", " ")}</p>}
        <div className="row">
          <small>Order budget</small>
          {price(
            Math.min(
              cart?.effective_budget ?? profile.default_budget,
              chat?.rules.budget ?? Infinity,
            ),
          )}
        </div>
        {cart?.estimated_delivery_minutes && (
          <div className="row">
            <Clock3 />
            {cart.estimated_delivery_minutes} min
          </div>
        )}
        <div className="row">
          <h3>Total</h3>
          <h3>{price(cart?.total ?? 0)}</h3>
        </div>
        <button
          className="primary"
          disabled={busy || !cart?.items.length}
          onClick={() =>
            pending && !stale
              ? (open(""), bottom.current?.scrollIntoView())
              : run({ kind: "preview" })
          }
        >
          {pending && !stale ? "Awaiting confirmation" : "Review order"}
        </button>
      </aside>
      {panel && !["cart", "nav"].includes(panel) && (
        <section
          className="modal"
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => e.key === "Escape" && open("")}
        >
          {close}
          {panel === "profile" && (
            <Account profile={profile} done={() => navigate(id)} />
          )}
          {panel === "credentials" && <Keys endpoint={index?.endpoint ?? ""} />}
          {panel === "browse" && (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                run({ kind: "browse", query });
              }}
            >
              <h2>Browse dishes</h2>
              <input
                autoFocus
                aria-label="Find dishes"
                placeholder="Cuisine, dish or restaurant"
                maxLength={100}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <button disabled={busy} className="primary">
                Show available dishes
              </button>
            </form>
          )}
          {panel === "orders" && (
            <div className="form">
              <h2>Orders</h2>
              {selected ? (
                <Tracking
                  id={selected}
                  cancel={() => run({ kind: "cancel", order_id: selected })}
                />
              ) : orders.length ? (
                orders.map((o) => (
                  <button key={o.order_id} onClick={() => track(o.order_id)}>
                    {o.restaurant_name} · {price(o.total)} · {o.status}
                  </button>
                ))
              ) : (
                "No recent orders"
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
function Voice({
  stopAudio,
  write,
  fail,
}: {
  stopAudio: () => void;
  write: (s: string) => void;
  fail: (s: string) => void;
}) {
  type Speech = {
    lang: string;
    start: () => void;
    stop: () => void;
    onresult: (e: { results: { transcript: string }[][] }) => void;
    onerror: () => void;
    onend: () => void;
  };
  const [ready, enable] = useState(false),
    [on, toggle] = useState(false);
  const mic = useRef<Speech | null>(null);
  useEffect(() => {
    const w = window as Window & {
      SpeechRecognition?: new () => Speech;
      webkitSpeechRecognition?: new () => Speech;
    };
    const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!ctor) return;
    const m = (mic.current = new ctor());
    m.lang = "en-IN";
    m.onresult = (e) => write(e.results[0][0].transcript.slice(0, 1500));
    m.onerror = () =>
      fail("Voice unavailable. Check microphone access or type instead.");
    m.onend = () => toggle(false);
    enable(true);
    return () => m.stop();
  }, []);
  return ready ? (
    <button
      type="button"
      aria-label={on ? "Stop listening" : "Dictate"}
      onClick={() => {
        if (on) mic.current?.stop();
        else {
          stopAudio();
          try {
            mic.current?.start();
            toggle(true);
          } catch {
            fail("Could not start the microphone. Type instead.");
          }
        }
      }}
    >
      {on ? <Square /> : <Mic />}
    </button>
  ) : null;
}
