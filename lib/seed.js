/**
 * SQLite schema and seed data for the PAPYRUS store.
 * Rows keep the full object as JSON in `data` next to a few indexed columns,
 * so pages can read the same shapes the templates expect.
 */
import * as data from './data.mjs';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  slug TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  type TEXT NOT NULL,
  price INTEGER NOT NULL,
  stock INTEGER NOT NULL,
  featured INTEGER NOT NULL DEFAULT 0,
  bestseller INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  position INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  total INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  subject TEXT,
  body TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
`;

/** Turn the prototype's `.html` links into real app routes. */
export function withRoutes() {
  const categories = data.categories.map((category) => ({
    ...category,
    url: `/category/${category.slug}`,
  }));
  const categoryUrl = new Map(categories.map((category) => [category.slug, category.url]));
  const products = data.products.map((product) => ({
    ...product,
    url: `/product/${product.slug}`,
    categoryUrl: categoryUrl.get(product.category),
  }));
  const posts = data.posts.map((post) => ({
    ...post,
    url: `/blog/${post.slug}`,
  }));
  return { categories, products, posts, orders: data.orders };
}

export function seed(db) {
  const { categories, products, posts, orders } = withRoutes();

  const insertCategory = db.prepare('INSERT OR REPLACE INTO categories (slug, position, data) VALUES (?, ?, ?)');
  const insertProduct = db.prepare(
    'INSERT OR REPLACE INTO products (slug, name, category, type, price, stock, featured, bestseller, position, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insertPost = db.prepare('INSERT OR REPLACE INTO posts (slug, title, position, data) VALUES (?, ?, ?, ?)');
  const insertOrder = db.prepare('INSERT OR REPLACE INTO orders (id, created_at, status, total, data) VALUES (?, ?, ?, ?, ?)');

  db.transaction(() => {
    categories.forEach((category, index) => insertCategory.run(category.slug, index, JSON.stringify(category)));
    products.forEach((product, index) =>
      insertProduct.run(
        product.slug,
        product.name,
        product.category,
        product.type,
        product.price,
        product.stock ? 1 : 0,
        product.featured ? 1 : 0,
        product.bestseller ? 1 : 0,
        index,
        JSON.stringify(product),
      ),
    );
    posts.forEach((post, index) => insertPost.run(post.slug, post.title, index, JSON.stringify(post)));
    orders.forEach((order) => insertOrder.run(order.id, order.date, order.status, order.total, JSON.stringify(order)));
  })();
}
