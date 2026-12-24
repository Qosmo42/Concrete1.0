/**
 * Bridges the SQLite data with the HTML views and prepares the browser payload.
 */
import * as data from './data.mjs';
import { getCategories, getProducts, getPosts, getOrders } from './db.js';
import { renderView } from './template.js';

export const faNum = data.faNum;
export const money = data.money;
export const site = data.site;

/** Product data the browser needs for cart, pricing and search. */
export function clientPayload({ products, orders }) {
  return {
    site: { name: data.site.name, shippingThreshold: data.site.shippingThreshold },
    orders: orders.map((order) => ({
      id: order.id,
      date: order.date,
      status: order.status,
      statusLabel: order.statusLabel,
      totalLabel: order.totalLabel,
      itemCountLabel: order.itemCountLabel,
      items: (order.items || []).map((item) => ({
        name: item.name,
        qty: item.qty,
        qtyLabel: item.qtyLabel,
        options: item.options,
      })),
      tracking: order.tracking,
    })),
    products: products.map((product) => ({
      slug: product.slug,
      name: product.name,
      price: product.price,
      unit: product.unit,
      minQty: product.minQty,
      step: product.step,
      image: String(product.image || '').startsWith('/') ? product.image : `/${product.image}`,
      url: product.url,
      type: product.type,
      options: product.options,
      tiers: product.tiers || [],
      filesRequired: Boolean(product.filesRequired),
    })),
  };
}

function baseData() {
  const categories = getCategories();
  const products = getProducts();
  const posts = getPosts();
  const orders = getOrders();
  return {
    site: data.site,
    categories,
    products,
    posts,
    orders,
    bestsellers: products.filter((product) => product.bestseller),
    featuredProducts: products.filter((product) => product.featured),
    designServices: products.filter((product) =>
      ['cart-visit', 'banner-tablighati', 'menu-restorani'].includes(product.slug),
    ),
    productsCountLabel: data.faNum(products.length),
    postsCountLabel: data.faNum(posts.length),
    ordersCountLabel: data.faNum(orders.length),
    clients: data.clients,
    paymentGateways: data.paymentGateways,
    seo: data.seo,
    portfolio: data.portfolio,
    features: data.features,
    featuresSecondary: data.featuresSecondary,
    processSteps: data.processSteps,
    printingCapabilities: data.printingCapabilities,
    faqs: data.faqs,
    testimonials: data.testimonials,
    provinces: data.provinces,
    deliveryMethods: data.deliveryMethods,
    namad: data.namad,
    nav: {},
    page: {},
    breadcrumbs: [],
  };
}

/** The prototype links pages as `*.html`; the app uses clean routes. */
export function rewriteHtml(html) {
  return html
    .replace(/href="index\.html/g, 'href="/')
    .replace(/href="([a-z0-9-]+)\.html/g, 'href="/$1')
    .replace(/action="shop\.html"/g, 'action="/shop"')
    .replace(/(src|href)="images\//g, '$1="/images/')
    .replace(/(src|href)="fonts\//g, '$1="/fonts/');
}

/** Shared shell: skip link, icon sprite and header (top), overlays and footer (bottom). */
export function renderShell() {
  const base = baseData();
  const payload = clientPayload(base);
  const dataJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  return {
    top: rewriteHtml(renderView('shell-top', base)),
    bottom: rewriteHtml(renderView('shell-bottom', { ...base, dataJson })),
  };
}

/** Render one page view with DB data and its head metadata. */
export function renderPage(view, { title, description, active = '', data: pageData = {}, breadcrumbs = [] }) {
  const base = baseData();
  const nav = {
    home: active === 'home',
    shop: active === 'shop',
    custom: active === 'custom',
    about: active === 'about',
    contact: active === 'contact',
    account: active === 'account',
    support: active === 'support',
    blog: active === 'blog',
    cart: active === 'cart',
  };
  const ctx = {
    ...base,
    ...pageData,
    breadcrumbs,
    nav,
    page: { title, description, active },
  };
  return {
    html: rewriteHtml(renderView(`pages/${view}`, ctx)),
    meta: { title, description, active },
  };
}
