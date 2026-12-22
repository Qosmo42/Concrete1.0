import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Menu,
  Heart,
  ShoppingBag,
  UserRound,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ArrowUpRight,
  Star,
  Truck,
  Trash2,
  Package,
  Plus,
  Minus,
  Check,
  SlidersHorizontal,
  ShieldCheck,
  Mail,
} from "lucide-react";
const money = (n) => "$" + n.toFixed(2),
  pic = (id) => "/photos/" + id + ".jpg",
  go = (path) => (location.hash = path),
  read = (f) => Object.fromEntries(new FormData(f)),
  avg = (p) =>
    p.reviews.reduce((s, r) => s + r.stars, 0) / (p.reviews.length || 1);
const slides = [
  [51, "The Signature", "Edit", "Women"],
  [11, "Modern", "Essentials", "Men"],
  [35, "Soft", "Layers", "Women"],
];
const guest = () =>
  JSON.parse(localStorage.getItem("novia") || '{"cart":[],"wish":[]}');
function Logo() {
  return (
    <a className="logo" href="#home">
      <span>
        <img src="/novia.jpg" alt="" />
      </span>
      NOVIA
    </a>
  );
}
function Field({ label, k, value = "", type = "text", ...props }) {
  return (
    <label>
      {label}
      <input required type={type} name={k} defaultValue={value} {...props} />
    </label>
  );
}
function App() {
  const [route, R] = state(location.hash.slice(1) || "home"),
    [data, D] = state(null),
    [bag, B] = state(guest),
    [msg, M] = state(""),
    [panel, P] = state(""),
    [slide, S] = state(0),
    [busy, F] = state(false),
    [fatal, E] = state("");
  const [path, arg] = route.split("/"),
    u = data?.user,
    products = data?.products || [],
    find = (id) => products.find((p) => p.id === id),
    cart = bag.cart.filter((i) => find(i.id)?.sizes.includes(i.size)),
    wish = bag.wish.filter(find),
    count = cart.reduce((s, i) => s + i.qty, 0),
    sub = cart.reduce((s, i) => s + i.qty * find(i.id).price, 0),
    shipping = sub >= 120 || !sub ? 0 : 8,
    total = sub + shipping;
  function toast(s) {
    M(s);
    clearTimeout(window.tip);
    window.tip = setTimeout(() => M(""), 3200);
  }
  async function api(action, body) {
    const r = await fetch(
      "/api/" + action,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Novia": "store" },
            body: JSON.stringify(body),
          }
        : {},
    );
    const d = await r.json();
    if (!r.ok) throw Error(d.error);
    D(d);
    if (d.user) B({ cart: d.cart, wish: d.wish });
    return d;
  }
  async function run(fn) {
    if (busy) return;
    F(true);
    try {
      await fn();
    } catch (err) {
      toast(err.message);
    } finally {
      F(false);
    }
  }
  useEffect(() => {
    const hash = () => {
      R(location.hash.slice(1) || "home");
      P("");
      scrollTo(0, 0);
    };
    window.addEventListener("hashchange", hash);
    api("state").catch((e) => E(e.message));
    return () => window.removeEventListener("hashchange", hash);
  }, []);
  function save(c, w) {
    if (u) return run(() => api("bag", { cart: c, wish: w }));
    const b = { cart: c, wish: w };
    B(b);
    localStorage.setItem("novia", JSON.stringify(b));
  }
  function toggle(id) {
    save(
      cart,
      wish.includes(id) ? wish.filter((i) => i !== id) : [id, ...wish],
    );
  }
  function adjust(id, size, n) {
    const p = find(id);
    if (
      n > 0 &&
      cart.filter((x) => x.id === id).reduce((s, x) => s + x.qty, 0) + n >
        p.stock
    )
      return toast("No more units available");
    const match = (i) => i.id === id && i.size === size;
    const c = cart.some(match)
      ? cart
          .map((i) => (match(i) ? { ...i, qty: i.qty + n } : i))
          .filter((i) => i.qty > 0)
      : [...cart, { id, size, qty: n }];
    save(c, wish);
    if (n > 0 && path !== "bag") toast("Added to your bag");
  }
  if (!data) return <main className="page">{fatal || "Opening NOVIA…"}</main>;
  function link(title, path) {
    return (
      <a
        key={path}
        className={route === path ? "active" : ""}
        href={"#" + path}
        onClick={() => P("")}
      >
        {title}
      </a>
    );
  }
  const nav = (
    <>
      {link("Home", "home")}
      {link("Collection", "shop")}
      {link("Women", "shop/Women")}
      {link("Men", "shop/Men")}
      {link("Kids", "shop/Kids")}
      {link("About", "about")}
      {u?.admin && link("Admin", "admin")}
    </>
  );
  function hearts(p) {
    return (
      <button
        className="heart"
        aria-label="Toggle favorite"
        onClick={() => toggle(p.id)}
      >
        <Heart fill={wish.includes(p.id) ? "currentColor" : "none"} />
      </button>
    );
  }
  function cards(list) {
    return (
      <div className="cards">
        {list.map((p) => (
          <article key={p.id}>
            <div className="photo">
              <a href={"#item/" + p.id}>
                <img loading="lazy" src={p.images[0]} alt={p.name} />
              </a>
              {hearts(p)}
              {(!p.stock || p.featured) && (
                <small className="badge">
                  {!p.stock ? "Sold out" : "Featured"}
                </small>
              )}
            </div>
            <a href={"#item/" + p.id}>
              <div className="row caption">
                <b>{p.name}</b>
                <span>{money(p.price)}</span>
              </div>
              <small>
                {p.category} / {p.type}{" "}
                {avg(p) > 0 && " · ★ " + avg(p).toFixed(1)}
              </small>
            </a>
          </article>
        ))}
      </div>
    );
  }
  const [hero, first, last, category] = slides[slide];
  function home() {
    return (
      <>
        <section className={"hero s" + slide}>
          <img key={hero} src={pic(hero)} alt="" />
          <div className="heroText">
            <div className="eyebrow">Discover more. Shop better.</div>
            <h1>
              {first}
              <br />
              <i>{last}</i>
            </h1>
            <a className="btn light" href={"#shop/" + category}>
              Shop {category}
              <ArrowRight />
            </a>
          </div>
          <div className="controls">
            <button
              aria-label="Previous collection"
              onClick={() => S((slide + 2) % 3)}
            >
              <ChevronLeft />
            </button>
            <span>0{slide + 1}　/　03</span>
            <button
              aria-label="Next collection"
              onClick={() => S((slide + 1) % 3)}
            >
              <ChevronRight />
            </button>
          </div>
        </section>
        <section className="section">
          <div className="row title">
            <h2>The NOVIA Edit</h2>
            <a href="#shop">
              Shop all <ArrowUpRight />
            </a>
          </div>
          {cards(
            products
              .filter((p) => p.featured)
              .concat(products.filter((p) => !p.featured))
              .slice(0, 4),
          )}
        </section>
        <section className="categories">
          {[
            ["Women", 30],
            ["Men", 31],
            ["Kids", 21],
          ].map(([c, id]) => (
            <a href={"#shop/" + c} key={id}>
              <img src={pic(id)} />
              <h2>
                {c} <ArrowUpRight />
              </h2>
            </a>
          ))}
        </section>
        <Top
          list={[...products].sort(
            (a, b) =>
              avg(b) - avg(a) || Number(b.featured) - Number(a.featured),
          )}
          cards={cards}
        />
        <section className="join">
          <h2>Letters from NOVIA</h2>
          <p>Get collection news and styling notes in your inbox.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              run(async () => {
                await api("subscribe", read(f));
                f.reset();
                toast("You’re on the list.");
              });
            }}
          >
            <input
              required
              type="email"
              aria-label="Newsletter email"
              placeholder="Email address"
              name="email"
            />
            <button aria-label="Subscribe">
              <ArrowRight />
            </button>
          </form>
        </section>
      </>
    );
  }
  function totals() {
    return (
      <aside>
        <h3>Order summary</h3>
        {cart.map((i, j) => (
          <p className="row" key={j}>
            <span>
              {find(i.id).name} · {i.size} × {i.qty}
            </span>
            {money(i.qty * find(i.id).price)}
          </p>
        ))}
        <hr />
        <p className="row">
          Subtotal <span>{money(sub)}</span>
        </p>
        <p className="row">
          Shipping <span>{shipping ? money(shipping) : "Free"}</span>
        </p>
        <h3 className="row">
          Total <span>{money(total)}</span>
        </h3>
        {path === "bag" && (
          <a className="btn" href="#checkout">
            Checkout <ArrowRight />
          </a>
        )}
      </aside>
    );
  }
  function empty(t) {
    return (
      <div className="empty">
        <h2>{t}</h2>
        <a className="btn" href="#shop">
          Explore collection
        </a>
      </div>
    );
  }
  function bagPage() {
    return !cart.length ? (
      empty("Your bag is empty")
    ) : (
      <>
        <h2>Shopping bag ({count})</h2>
        <div className="split">
          <div>
            {cart.map(({ id, size, qty }, j) => (
              <div key={j} className="line">
                <img src={find(id).images[0]} />
                <div>
                  <a href={"#item/" + id}>{find(id).name}</a>
                  <p>
                    Size {size} · {money(find(id).price)}
                  </p>
                  <div className="qty">
                    <button
                      aria-label="Decrease"
                      onClick={() => adjust(id, size, -1)}
                    >
                      <Minus />
                    </button>
                    {qty}
                    <button
                      aria-label="Increase"
                      onClick={() => adjust(id, size, 1)}
                    >
                      <Plus />
                    </button>
                  </div>
                </div>
                <button
                  aria-label="Remove"
                  onClick={() => adjust(id, size, -qty)}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
          {totals()}
        </div>
      </>
    );
  }
  function login() {
    const reg = path === "register",
      dest =
        arg ||
        (["orders", "checkout", "admin"].includes(path) ? path : "account");
    return (
      <form
        className="narrow form"
        onSubmit={(e) => {
          e.preventDefault();
          const b = read(e.target);
          run(async () => {
            const d = await api(reg ? "register" : "login", b);
            if (cart.length || wish.length) {
              const c = [...d.cart];
              for (const x of cart) {
                const y = c.find((y) => x.id === y.id && x.size === y.size);
                if (y) y.qty = Math.max(y.qty, x.qty);
                else c.push(x);
              }
              await api("bag", {
                cart: c,
                wish: [...new Set([...wish, ...d.wish])],
              });
              localStorage.removeItem("novia");
            }
            go(d.user.admin && dest === "account" ? "admin" : dest);
          });
        }}
      >
        <h2>{reg ? "Create account" : "Welcome back"}</h2>
        {reg && <Field label="Full name" k="name" />}
        <Field label="Email" type="email" k="email" />
        <Field
          label="Password"
          type="password"
          minLength="8"
          placeholder="At least 8 characters"
          k="password"
        />
        <button className="btn">{reg ? "Create account" : "Sign in"}</button>
        <a href={"#" + (reg ? "login" : "register") + "/" + dest}>
          {reg ? "Have an account? Sign in" : "New here? Create account"}
        </a>
      </form>
    );
  }
  function checkout() {
    return !cart.length ? (
      empty("Your bag is empty")
    ) : (
      <>
        <h2>Checkout</h2>
        <div className="split">
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const b = read(e.target);
              run(async () => {
                await api("order", { ...b, total });
                go("orders");
                toast("Order placed");
              });
            }}
          >
            <h3>Shipping address</h3>
            <Field k="name" label="Recipient" value={u.name} />
            <Field k="phone" label="Phone" />
            <Field k="address" label="Street address" />
            <div className="row">
              <Field k="city" label="City" />
              <Field k="postal" label="Postal code" />
            </div>
            <Field k="country" label="Country" />
            <p>Cash on delivery · Pay when your order arrives.</p>
            <button className="btn">Place order · {money(total)}</button>
          </form>
          {totals()}
        </div>
      </>
    );
  }
  function orders(admin = false) {
    const list = data.orders.filter((o) => admin || o.uid === u.id);
    return (
      <>
        {!admin && <h2>My orders</h2>}
        {!list.length && empty("No orders yet")}
        {list.map((o) => (
          <section className="order" key={o.id}>
            <div className="row">
              <b>
                #{o.id} · {o.date.slice(0, 10)}
              </b>
              <b>{money(o.total)}</b>
            </div>
            <p>{o.method}</p>
            {admin ? (
              <select
                value={o.status}
                onChange={(e) =>
                  run(() => api("status", { id: o.id, status: e.target.value }))
                }
              >
                {data.statuses.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            ) : (
              <b>
                <Truck /> {o.status}
              </b>
            )}
            {o.items.map((i, k) => (
              <div key={k} className="line">
                <img src={i.image} />
                <span>
                  {i.name} · {i.size} × {i.qty}
                </span>
                <b>{money(i.qty * i.price)}</b>
              </div>
            ))}
            <p>
              {Object.values(o.ship).join(" · ")} · {o.email}
            </p>
          </section>
        ))}
      </>
    );
  }
  function account() {
    return (
      <div className="narrow">
        <h2>My account</h2>
        <div className="actions">
          <a href="#orders">My orders</a>
          {u.admin && <a href="#admin">Admin</a>}
          <button
            onClick={() =>
              run(async () => {
                await api("logout", {});
                B(guest());
                go("home");
              })
            }
          >
            Sign out
          </button>
        </div>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            const b = read(e.target);
            run(async () => {
              await api("profile", b);
              toast("Profile updated");
            });
          }}
        >
          <Field label="Name" k="name" value={u.name} />
          <Field label="Email" k="email" value={u.email} />
          <Field
            type="password"
            k="current"
            label="Current password to change email or password"
            required={false}
          />
          <Field
            type="password"
            k="password"
            label="New password (optional)"
            required={false}
          />
          <button className="btn">Save profile</button>
        </form>
      </div>
    );
  }
  function page() {
    if (
      ["login", "register", "account", "orders", "admin", "checkout"].includes(
        path,
      ) &&
      !u
    )
      return login();
    switch (path) {
      case "shop":
        return <Shop key={route} arg={arg} products={products} cards={cards} />;
      case "wish":
        return wish.length ? (
          <>
            <h2>Saved pieces</h2>
            {cards(wish.map(find))}
          </>
        ) : (
          empty("Your wishlist is empty")
        );
      case "item":
        return find(arg) ? (
          <Item
            key={arg}
            {...{
              p: find(arg),
              hearts,
              adjust,
              u,
              run,
              api,
              toast,
              cards,
              products,
            }}
          />
        ) : (
          empty("Item unavailable")
        );
      case "bag":
        return bagPage();
      case "checkout":
        return checkout();
      case "orders":
        return (
          <>
            <button onClick={() => run(() => api("state"))}>
              Refresh orders
            </button>
            {orders()}
          </>
        );
      case "account":
      case "register":
      case "login":
        return account();
      case "admin":
        return u.admin ? (
          <Admin {...{ data, api, run, orders, toast }} />
        ) : (
          empty("Administrator access required")
        );
      case "about":
        return (
          <div className="split">
            <img className="cover" src={pic(27)} />
            <div>
              <small>ABOUT NOVIA</small>
              <h2>
                Discover more.
                <br />
                <i>Shop better.</i>
              </h2>
              <p>
                NOVIA brings everyday layers, occasion pieces and children’s
                clothing together in one collection. Start with a favourite
                colour, browse by fit, or save a few pieces to compare later.
              </p>
              <a className="btn" href="#shop">
                Browse collection
              </a>
            </div>
          </div>
        );
      case "contact":
        return (
          <form
            className="form narrow"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              run(async () => {
                await api("message", read(f));
                f.reset();
                toast("Message received");
              });
            }}
          >
            <h2>Contact NOVIA</h2>
            <Field k="name" label="Name" />
            <Field k="email" type="email" label="Email" />
            <label>
              How can we help?
              <textarea name="message" required maxLength="2000" />
            </label>
            <button className="btn">Send message</button>
          </form>
        );
      default:
        return empty("Page not found");
    }
  }
  return (
    <>
      <div className="strip">
        Complimentary shipping on orders of $120 or more
      </div>
      <header>
        <button
          className="mobile"
          aria-label="Menu"
          onClick={() => P(panel ? "" : "menu")}
        >
          <Menu />
        </button>
        <Logo />
        <nav>{nav}</nav>
        <div className="icons">
          <button
            aria-label="Search"
            onClick={() => P(panel === "search" ? "" : "search")}
          >
            <Search />
          </button>
          <a href="#account" aria-label="Account">
            <UserRound />
          </a>
          <a href="#wish" aria-label="Wishlist">
            <Heart />
            {wish.length > 0 && <em>{wish.length}</em>}
          </a>
          <a href="#bag" aria-label="Bag">
            <ShoppingBag />
            {count > 0 && <em>{count}</em>}
          </a>
        </div>
      </header>
      {panel === "menu" && <div className="drawer">{nav}</div>}
      {panel === "search" && (
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            go("shop/q" + encodeURIComponent(e.target.q.value));
            P("");
          }}
        >
          <Search />
          <input autoFocus name="q" placeholder="Search the collection" />
          <button>Search</button>
          <button type="button" onClick={() => P("")}>
            <X />
          </button>
        </form>
      )}
      <main key={route} className={path === "home" ? "" : "page"}>
        {path === "home" ? home() : page()}
      </main>
      <footer>
        <div>
          <a className="footerLogo" href="#home" aria-label="NOVIA home">
            <img src="/novia.jpg" alt="NOVIA" />
          </a>
          <p>Discover More. Shop Better.</p>
        </div>
        <div>
          <b>Shop</b>
          {link("Collection", "shop")}
          {link("Saved pieces", "wish")}
          {link("My orders", "orders")}
        </div>
        <div>
          <b>NOVIA</b>
          {link("About us", "about")}
          {link("Contact", "contact")}
          {link("My account", "account")}
        </div>
      </footer>
      {msg && (
        <div role="status" className="toast">
          {msg}
        </div>
      )}
      {busy && <div className="busy" />}
    </>
  );
}
function Top({ list, cards }) {
  const [idx, I] = state(0);
  if (!list.length) return null;
  return (
    <section className="section">
      <div className="row title">
        <h2>{list.some(avg) ? "Top rated" : "More to explore"}</h2>
        <div className="actions">
          <button
            aria-label="Previous products"
            onClick={() => I((idx + list.length - 1) % list.length)}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label="Next products"
            onClick={() => I((idx + 1) % list.length)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      {cards(list.slice(idx).concat(list.slice(0, idx)).slice(0, 4))}
    </section>
  );
}
function decodeSearch(x) {
  try {
    return decodeURIComponent(x);
  } catch {
    return "";
  }
}
function Shop({ arg = "", products, cards }) {
  const [cat, C] = state(arg.startsWith("q") ? "" : arg),
    [q, Q] = state(arg.startsWith("q") ? decodeSearch(arg.slice(1)) : ""),
    [type, T] = state(""),
    [sort, O] = state(""),
    [page, N] = state(0);
  const list = products.filter(
    (p) =>
      (!cat || p.category === cat) &&
      (!type || p.type === type) &&
      [p.name, p.type, p.category, p.description]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  if (sort)
    list.sort((a, b) =>
      sort === "low"
        ? a.price - b.price
        : sort === "high"
          ? b.price - a.price
          : avg(b) - avg(a),
    );
  return (
    <>
      <h2>{cat || "The collection"}</h2>
      <div className="filters" onChange={() => N(0)}>
        <input
          placeholder="Search pieces"
          aria-label="Search pieces"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <select
          aria-label="Department"
          value={cat}
          onChange={(e) => C(e.target.value)}
        >
          <option value="">All departments</option>
          {["Women", "Men", "Kids"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Type"
          value={type}
          onChange={(e) => T(e.target.value)}
        >
          <option value="">All styles</option>
          {[...new Set(products.map((p) => p.type))].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => O(e.target.value)}
        >
          <option value="">Newest first</option>
          <option value="low">Price: low to high</option>
          <option value="high">Price: high to low</option>
          <option value="best">Highest rated</option>
        </select>
      </div>
      <p>{list.length} pieces</p>
      {cards(list.slice(page * 12, page * 12 + 12))}
      {!list.length && (
        <button
          onClick={() => {
            N(0);
            C("");
            T("");
            Q("");
          }}
        >
          Clear all filters
        </button>
      )}
      {list.length > 12 && (
        <div className="actions">
          {Array.from({ length: Math.ceil(list.length / 12) }, (_, i) => (
            <button
              className={page === i ? "btn" : ""}
              key={i}
              onClick={() => {
                N(i);
                scrollTo(0, 0);
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
function Item({ p, hearts, adjust, u, run, api, toast, cards, products }) {
  const [size, S] = state(""),
    [img, I] = state(0),
    [qty, N] = state(1);
  return (
    <>
      <p>
        <a href={"#shop/" + p.category}>← {p.category}</a> / {p.type}
      </p>
      <div className="split detail">
        <div>
          <img className="product" src={p.images[img]} alt={p.name} />
          {p.images.length > 1 &&
            p.images.map((x, i) => (
              <button key={x} onClick={() => I(i)}>
                <img className="thumb" src={x} />
              </button>
            ))}
        </div>
        <div>
          <small>NOVIA / {p.category}</small>
          <h2>{p.name}</h2>
          <h3>{money(p.price)}</h3>
          <a
            href="#reviews"
            onClick={(e) => {
              e.preventDefault();
              document.querySelector("#reviews").scrollIntoView();
            }}
          >
            {p.reviews.length
              ? "★ " + avg(p).toFixed(1) + " · " + p.reviews.length + " reviews"
              : "Write the first review"}
          </a>
          <p>{p.description}</p>
          <hr />
          <b>Select size</b>
          <div className="sizes">
            {p.sizes.map((s) => (
              <button
                className={size === s ? "sel" : ""}
                key={s}
                onClick={() => S(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="actions">
            <div className="qty">
              <button onClick={() => N(Math.max(1, qty - 1))}>
                <Minus />
              </button>
              {qty}
              <button onClick={() => N(Math.min(qty + 1, p.stock || 1))}>
                <Plus />
              </button>
            </div>
            {hearts(p)}
          </div>
          <button
            className="btn wide"
            disabled={!p.stock}
            onClick={() =>
              size ? adjust(p.id, size, qty) : toast("Choose your size")
            }
          >
            {p.stock ? "Add to bag" : "Sold out"}
            <ShoppingBag />
          </button>
          <p>
            <Truck /> Free delivery from $120
          </p>
          <p>
            <Package /> Cash on delivery
          </p>
        </div>
      </div>
      <div id="reviews">
        <h3>Customer reviews ({p.reviews.length})</h3>
        {p.reviews.map((r) => (
          <div key={r.name + r.text}>
            <b>
              {r.name} · {"★".repeat(r.stars)}
            </b>
            <p>{r.text}</p>
          </div>
        ))}
        {!u ? (
          <a href="#login">Sign in to review</a>
        ) : (
          !p.reviews.some((r) => r.mine) && (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                const v = read(e.target);
                run(async () => {
                  await api("review", { ...v, id: p.id });
                  toast("Review published");
                });
              }}
            >
              <select name="stars" aria-label="Rating">
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {"★".repeat(n)}
                  </option>
                ))}
              </select>
              <textarea
                required
                maxLength="800"
                name="text"
                placeholder="How was the fit?"
              />
              <button className="btn">Post review</button>
            </form>
          )
        )}
      </div>
      <h3>More for you</h3>
      {cards(
        products
          .filter((x) => x.category === p.category && x !== p)
          .slice(0, 4),
      )}
    </>
  );
}
function Admin({ data, api, run, orders, toast }) {
  const [tab, T] = state("Products"),
    [edit, A] = state(null);
  const { users, products, subscribers, messages } = data;
  function submit(e) {
    e.preventDefault();
    const f = e.target,
      b = read(f);
    run(async () => {
      if (tab === "Products") {
        const files = Array.from(f.photos.files);
        if (files.length > 4 || files.reduce((n, x) => n + x.size, 0) > 4500000)
          throw Error("Up to 4 photos, 4.5 MB combined");
        const images = await Promise.all(
          files.map(
            (x) =>
              new Promise((ok, no) => {
                const reader = new FileReader();
                reader.onload = () => ok(reader.result);
                reader.onerror = no;
                reader.readAsDataURL(x);
              }),
          ),
        );
        await api("product", { ...b, id: edit.id, images });
      } else await api("user", { ...b, id: edit.id });
      A(null);
      toast("Saved");
    });
  }
  function actions(x) {
    const isP = tab === "Products";
    return (
      <div className="actions">
        <button
          onClick={() => {
            A(x);
            scrollTo(0, 0);
          }}
        >
          Edit
        </button>
        <button
          aria-label="Delete"
          onClick={() =>
            confirm("Remove " + x.name + "?") &&
            run(() => api(isP ? "delete" : "removeUser", { id: x.id }))
          }
        >
          <Trash2 />
        </button>
      </div>
    );
  }
  return (
    <>
      <h2>Store management</h2>
      <div className="metrics">
        <div>{products.length} products</div>
        <div>{data.orders.length} orders</div>
        <div>{users.length} users</div>
        <div>
          {money(
            data.orders
              .filter((o) => o.status === "Delivered")
              .reduce((s, o) => s + o.total, 0),
          )}{" "}
          delivered
        </div>
      </div>
      <div className="actions">
        {["Products", "Orders", "Users", "Messages", "Newsletter"].map((x) => (
          <button
            className={tab === x ? "btn" : ""}
            key={x}
            onClick={() => {
              A(null);
              T(x);
            }}
          >
            {x}
          </button>
        ))}
        <button onClick={() => run(() => api("state"))}>Refresh</button>
      </div>
      {edit ? (
        <form key={edit.id || "new"} className="form narrow" onSubmit={submit}>
          <h3>
            {edit.id ? "Edit" : "Add"} {tab === "Products" ? "product" : "user"}
          </h3>
          <Field k="name" label="Name" value={edit.name} />
          {tab === "Products" ? (
            <>
              <label>
                Description
                <textarea
                  required
                  name="description"
                  defaultValue={edit.description}
                />
              </label>
              <label>
                Department
                <select name="category" defaultValue={edit.category}>
                  <option>Women</option>
                  <option>Men</option>
                  <option>Kids</option>
                </select>
              </label>
              <Field label="Type" k="type" value={edit.type} />
              <Field
                label="Sizes, separated by commas"
                k="sizes"
                value={edit.sizes?.join(", ") || "S, M, L"}
              />
              <Field
                label="Price (whole USD)"
                k="price"
                type="number"
                min="1"
                value={edit.price}
              />
              <Field
                label="Stock"
                k="stock"
                type="number"
                min="0"
                value={edit.stock}
              />
              <label>
                <input
                  type="checkbox"
                  name="featured"
                  defaultChecked={edit.featured}
                />{" "}
                Featured
              </label>
              <label>
                Photos (up to 4, 4.5 MB combined, replaces existing)
                <input
                  name="photos"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  required={!edit.id}
                />
              </label>
            </>
          ) : (
            <>
              <Field k="email" type="email" label="Email" value={edit.email} />
              <label>
                <input
                  type="checkbox"
                  name="admin"
                  defaultChecked={edit.admin}
                />{" "}
                Administrator
              </label>
            </>
          )}
          <button className="btn">Save</button>
          <button type="button" onClick={() => A(null)}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          {tab === "Products" && (
            <>
              <button className="btn" onClick={() => A({})}>
                Add product <Plus />
              </button>
              {products.map((p) => (
                <div className="line" key={p.id}>
                  <img src={p.images[0]} />
                  <div>
                    {p.name}
                    <p>
                      {money(p.price)} · {p.stock} in stock
                    </p>
                  </div>
                  {actions(p)}
                </div>
              ))}
            </>
          )}
          {tab === "Orders" && orders(true)}
          {tab === "Users" &&
            users.map((x) => (
              <div className="line" key={x.id}>
                <div>
                  {x.name} {x.admin && "· Administrator"}
                  <p>{x.email}</p>
                </div>
                {x.id !== data.user.id && actions(x)}
              </div>
            ))}
          {tab === "Messages" &&
            (messages.length
              ? messages.map((m, i) => (
                  <div className="order" key={i}>
                    <b>
                      {m.name} · {m.email}
                    </b>
                    <p>{m.message}</p>
                  </div>
                ))
              : "No messages yet.")}
          {tab === "Newsletter" &&
            (subscribers.length
              ? subscribers.map((x) => <p key={x}>{x}</p>)
              : "No subscribers yet.")}
        </>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
