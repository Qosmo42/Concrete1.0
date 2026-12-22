
const API_URL = 'https://dummyjson.com';

export const ProductService = {
  // Get all products
  getProducts: async () => {
    const response = await fetch(`${API_URL}/products?limit=0`);

    if (!response.ok) {
      throw new Error('Failed to fetch products');
    }

    const data = await response.json();
    return data.products;
  },

  // Get all categories
  getCategories: async () => {
    const response = await fetch(`${API_URL}/products/category-list`);

    if (!response.ok) {
      throw new Error('Failed to fetch categories');
    }

    return response.json();
  },

  // Add a new product
  addProduct: async (product: object) => {
    const response = await fetch(`${API_URL}/products/add`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(product),
    });

    if (!response.ok) {
      throw new Error('Failed to add product');
    }

    return response.json();
  },

  // Update an existing product
  updateProduct: async (id: number, product: object) => {
    const response = await fetch(`${API_URL}/products/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(product),
    });

    if (!response.ok) {
      throw new Error('Failed to update product');
    }

    return response.json();
  },

  // Delete a product
  deleteProduct: async (id: number) => {
    const response = await fetch(`${API_URL}/products/${id}`, {
      method: 'DELETE',
    });

    if (!response.ok) {
      throw new Error('Failed to delete product');
    }

    return response.json();
  },
};
