const express = require('express');
const app = express();
const PORT = 6000;

app.use(express.json());

// In-memory storage
let products = [];
let nextId = 1;

// 1. Create a product (POST /api/products)
app.post('/api/products', (req, res) => {
  const { name, price, category } = req.body;

  if (!name || price === undefined) {
    return res.status(400).json({ message: 'Name and price are required' });
  }

  const newProduct = {
    id: nextId++,
    name,
    price,
    category: category || 'General',
  };

  products.push(newProduct);
  return res.status(201).json({
    message: 'Product created successfully',
    product: newProduct,
  });
});

// 2. Get all products (GET /api/products)
app.get('/api/products', (req, res) => {
  return res.status(200).json({
    count: products.length,
    products,
  });
});

// 3. Get a single product by ID (GET /api/products/:id)
app.get('/api/products/:id', (req, res) => {
  const productId = parseInt(req.params.id);
  const product = products.find((p) => p.id === productId);

  if (!product) {
    return res.status(404).json({ message: 'Product not found' });
  }

  return res.status(200).json(product);
});

app.put('/api/products/:id', (req, res) => {
  const productId = parseInt(req.params.id);
  const product = products.find((p) => p.id === productId);

  if (!product) {
    return res.status(404).json({ message: 'Product not found' });
  }

  const { name, price, category } = req.body;
  if (name !== undefined) product.name = name;
  if (price !== undefined) product.price = price;
  if (category !== undefined) product.category = category;

  return res.status(200).json({
    message: 'Product updated successfully',
    product,
  });
});

// 5. Delete a product by ID (DELETE /api/products/:id)
app.delete('/api/products/:id', (req, res) => {
  const productId = parseInt(req.params.id);
  const index = products.findIndex((p) => p.id === productId);

  if (index === -1) {
    return res.status(404).json({ message: 'Product not found' });
  }

  const deletedProduct = products.splice(index, 1);
  return res.status(200).json({
    message: 'Product deleted successfully',
    product: deletedProduct[0],
  });
});


app.listen(PORT, () =>{
  console.log('Server Is Runining............')
});