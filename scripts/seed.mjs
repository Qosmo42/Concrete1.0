#!/usr/bin/env node
/** Reset the SQLite database and load the demo catalog again. */
import { resetDb, getProducts, getCategories, getPosts, getOrders } from '../lib/db.js';

resetDb();
console.log(
  `PAPYRUS database seeded: ${getProducts().length} products, ${getCategories().length} categories, ${getPosts().length} posts, ${getOrders().length} orders`,
);
