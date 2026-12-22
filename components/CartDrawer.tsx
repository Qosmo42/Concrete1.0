"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, MessageCircle, ShoppingBag, Truck, X } from "lucide-react";
import { useCart, cartCount, cartTotal } from "@/lib/store";
import { buildOrderMessage, hasWhatsApp, inr, whatsappHref } from "@/lib/whatsapp";
import { site } from "@/data/site";

const FREE_OVER = 999;
const SHIPPING = 79;

export default function CartDrawer() {
  const { items, open, setOpen, remove, setQty } = useCart();
  const [showDemo, setShowDemo] = useState(false);
  const [copied, setCopied] = useState(false);

  const total = cartTotal(items);
  const count = cartCount(items);
  const shipping = items.length === 0 || total >= FREE_OVER ? 0 : SHIPPING;
  const grand = total + shipping;
  const message = useMemo(() => buildOrderMessage(items), [items]);
  const live = hasWhatsApp();

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowDemo(false);
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <div
        className={`cart-overlay${open ? " open" : ""}`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={`cart-drawer${open ? " open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        aria-hidden={!open}
        inert={!open}
      >
        <div className="cart-head">
          <h3>Your Cart{count > 0 ? ` (${count})` : ""}</h3>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close cart">
            <X size={18} />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="cart-items">
            <div className="cart-empty">
              <ShoppingBag size={44} strokeWidth={1.4} style={{ color: "var(--gold)", marginInline: "auto" }} />
              <h4>Your cart is empty</h4>
              <p>Beautiful cotton kurtis are waiting for you.</p>
              <Link
                href="/shop/"
                className="btn btn-primary"
                style={{ marginTop: 22 }}
                onClick={() => setOpen(false)}
              >
                Shop the collection
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="cart-items">
              {items.map((item) => (
                <div className="cart-item" key={`${item.slug}-${item.size}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.image} alt="" />
                  <div>
                    <h4>{item.name}</h4>
                    <p className="ci-meta">
                      {item.color} · Size {item.size}
                    </p>
                    <div className="qty-row" aria-label={`Quantity for ${item.name}`}>
                      <button
                        onClick={() => setQty(item.slug, item.size, item.qty - 1)}
                        disabled={item.qty <= 1}
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <output>{item.qty}</output>
                      <button
                        onClick={() => setQty(item.slug, item.size, item.qty + 1)}
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>
                    <br />
                    <button
                      className="ci-remove"
                      onClick={() => remove(item.slug, item.size)}
                      aria-label={`Remove ${item.name} size ${item.size}`}
                    >
                      Remove
                    </button>
                  </div>
                  <span className="ci-price">{inr(item.price * item.qty)}</span>
                </div>
              ))}
            </div>

            <div className="cart-foot">
              <p className="free-ship">
                <Truck size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                {shipping === 0
                  ? "You’ve unlocked free shipping."
                  : `Add ${inr(FREE_OVER - total)} more for free shipping.`}
              </p>
              <div className="cart-line">
                <span>Subtotal</span>
                <span>{inr(total)}</span>
              </div>
              <div className="cart-line">
                <span>Shipping</span>
                <span>{shipping === 0 ? "Free" : inr(shipping)}</span>
              </div>
              <div className="cart-line total">
                <span>Total</span>
                <span>{inr(grand)}</span>
              </div>

              {live ? (
                <a
                  className="btn btn-primary btn-block"
                  href={whatsappHref(items)}
                  target="_blank"
                  rel="noreferrer"
                  style={{ marginTop: 16 }}
                >
                  <MessageCircle size={17} /> Order on WhatsApp
                </a>
              ) : (
                <button
                  className="btn btn-primary btn-block"
                  onClick={() => setShowDemo(true)}
                  style={{ marginTop: 16 }}
                >
                  <MessageCircle size={17} /> Order on WhatsApp
                </button>
              )}
              <p style={{ fontSize: 12.5, color: "var(--muted)", textAlign: "center", marginTop: 12 }}>
                {site.policies.shipping} {site.policies.returns}
              </p>
            </div>
          </>
        )}
      </aside>

      {showDemo && (
        <div className="modal-backdrop" onClick={() => setShowDemo(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Demo order summary"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="eyebrow">Demo checkout</span>
            <h3>Almost there</h3>
            <p>
              This is a frontend demo, so no real order is placed. In the live store this
              button opens WhatsApp at <strong>{site.shortName}</strong> with the order
              below ready to send. Add the store’s WhatsApp number in{" "}
              <code>data/site.ts</code> to go live.
            </p>
            <pre className="order-box">{message}</pre>
            <div className="modal-actions">
              <button className="btn btn-outline" onClick={copyMessage}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Copied" : "Copy order"}
              </button>
              <button className="btn btn-primary" onClick={() => setShowDemo(false)}>
                Continue shopping
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
