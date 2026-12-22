
'use client';

// React hooks
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

// MUI components
import {
  Box,
  Typography,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  CircularProgress,
  Alert,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Button,
} from '@mui/material';

// Icons
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import SearchIcon from '@mui/icons-material/Search';

// Project components and services
import DashboardLayout from '../components/DashboardLayout';
import { ProductService } from '../services/product-services';

// Product structure
type Product = {
  id: number;
  title: string;
  price: number;
  category: string;
  thumbnail: string;
  stock: number;
};

// Empty values for the Add and Edit forms
const initialFormData = {
  title: '',
  price: '',
  category: '',
  stock: '',
};

function ProductsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Product list, loading and error
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Search and pagination
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [searchText, setSearchText] = useState('');

  // Stores IDs of products added during this session
  const [localAddedProductIds, setLocalAddedProductIds] = useState<number[]>([]);

  // Category states
  const [openCategories, setOpenCategories] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryName, setCategoryName] = useState('');

  // Edit states
  const [openEdit, setOpenEdit] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete states
  const [openDelete, setOpenDelete] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Add states
  const [openAdd, setOpenAdd] = useState(false);
  const [adding, setAdding] = useState(false);
  const [imageUrl, setImageUrl] = useState('');

  // Form data shared by Add and Edit
  const [formData, setFormData] = useState(initialFormData);

  // Open Categories dialog when the URL contains ?dialog=categories
  useEffect(() => {
    if (searchParams.get('dialog') === 'categories') {
      setOpenCategories(true);
    } else {
      setOpenCategories(false);
    }
  }, [searchParams]);

  // Get products from the API when the page loads
  useEffect(() => {
    const fetchProducts = async () => {
      try {
        // productsData contains the products received from the API
        const productsData = await ProductService.getProducts();

        setProducts(productsData);

        // Get category names without adding duplicates
        const uniqueCategories: string[] = [];

        for (let i = 0; i < productsData.length; i++) {
          const category = productsData[i].category;

          if (category && !uniqueCategories.includes(category)) {
            uniqueCategories.push(category);
          }
        }

        setCategories(uniqueCategories);
      } catch {
        setError('Unable to load products. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchProducts();
  }, []);

  // Check whether the form contains valid product details
  // This function is shared by Add and Edit
  const isValidForm = () => {
    const price = Number(formData.price);
    const stock = Number(formData.stock);

    if (
      !formData.title.trim() ||
      !formData.category.trim() ||
      formData.price.trim() === '' ||
      formData.stock.trim() === '' ||
      isNaN(price) ||
      isNaN(stock) ||
      !Number.isInteger(stock) ||
      price < 0 ||
      stock < 0
    ) {
      alert('Please enter valid product details.');
      return false;
    }

    return true;
  };

  // Search products by name or category
  const filteredProducts = products.filter((product) => {
    return (
      product.title.toLowerCase().includes(searchText.toLowerCase()) ||
      product.category.toLowerCase().includes(searchText.toLowerCase())
    );
  });

  // Add a new category
  const handleAddCategory = () => {
    const newCategory = categoryName.trim();

    if (!newCategory) {
      alert('Please enter a category name.');
      return;
    }

    // Check whether the category already exists
    for (let i = 0; i < categories.length; i++) {
      if (categories[i].toLowerCase() === newCategory.toLowerCase()) {
        alert('This category already exists.');
        return;
      }
    }

    setCategories([...categories, newCategory]);
    setCategoryName('');
  };

  // Delete a category
  const handleDeleteCategory = (categoryToDelete: string) => {
    const updatedCategories = categories.filter(
      (category) => category !== categoryToDelete
    );

    setCategories(updatedCategories);
  };

  // Close Categories dialog
  const handleCloseCategories = () => {
    setOpenCategories(false);
    setCategoryName('');
    router.replace('/products');
  };

  // Open Add Product dialog and clear previous inputs
  const handleOpenAdd = () => {
    setFormData(initialFormData);
    setImageUrl('');
    setOpenAdd(true);
  };

  // Close Add Product dialog
  const handleCloseAdd = () => {
    if (adding) return;

    setOpenAdd(false);
    setFormData(initialFormData);
    setImageUrl('');
  };

  // Add a new product
  const handleAdd = async () => {
    if (!isValidForm()) return;

    try {
      setAdding(true);

      // Prepare the values before sending them to the API
      const newProductData = {
        title: formData.title.trim(),
        price: Number(formData.price),
        category: formData.category.trim(),
        stock: Number(formData.stock),
        thumbnail: imageUrl.trim(),
      };

      const response = await ProductService.addProduct(newProductData);

      // Create a product using the API response
      const newProduct: Product = {
        id: response.id,
        title: response.title,
        price: response.price,
        category: response.category,
        stock: response.stock,
        thumbnail: response.thumbnail || imageUrl.trim(),
      };

      // Add the new product at the beginning of the list
      setProducts([newProduct, ...products]);

      // Save its ID because we added it during this session
      setLocalAddedProductIds([
        ...localAddedProductIds,
        newProduct.id,
      ]);

      // Add its category if it does not already exist
      let categoryExists = false;

      for (let i = 0; i < categories.length; i++) {
        if (
          categories[i].toLowerCase() === newProduct.category.toLowerCase()
        ) {
          categoryExists = true;
          break;
        }
      }

      if (!categoryExists) {
        setCategories([...categories, newProduct.category]);
      }

      // Clear search and go to the first page
      setSearchText('');
      setPage(0);

      // Close and reset the Add Product form
      setOpenAdd(false);
      setFormData(initialFormData);
      setImageUrl('');
    } catch {
      alert('Unable to add product. Please try again.');
    } finally {
      setAdding(false);
    }
  };

  // Open Edit dialog and fill it with the selected product details
  const handleEdit = (product: Product) => {
    setSelectedProduct(product);

    setFormData({
      title: product.title,
      price: String(product.price),
      category: product.category,
      stock: String(product.stock),
    });

    setOpenEdit(true);
  };

  // Close Edit dialog
  const handleCloseEdit = () => {
    setOpenEdit(false);
    setSelectedProduct(null);
  };

  // Update form values when the user types
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;

    setFormData({
      ...formData,
      [name]: value,
    });
  };

  // Update an existing product
  const handleUpdate = async () => {
    if (!selectedProduct || !isValidForm()) return;

    try {
      setSaving(true);

      const updatedData = {
        title: formData.title.trim(),
        price: Number(formData.price),
        category: formData.category.trim(),
        stock: Number(formData.stock),
      };

      // Send updated details to the API
      await ProductService.updateProduct(selectedProduct.id, updatedData);

      // Replace the old product with the updated details
      const updatedProducts = products.map((product) => {
        if (product.id === selectedProduct.id) {
          return { ...product, ...updatedData };
        }

        return product;
      });

      setProducts(updatedProducts);

      // Add the new category if it does not already exist
      let categoryExists = false;

      for (let i = 0; i < categories.length; i++) {
        if (
          categories[i].toLowerCase() === updatedData.category.toLowerCase()
        ) {
          categoryExists = true;
          break;
        }
      }

      if (!categoryExists) {
        setCategories([...categories, updatedData.category]);
      }

      handleCloseEdit();
    } catch {
      alert('Unable to update product. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Open Delete confirmation dialog
  const handleOpenDelete = (product: Product) => {
    setDeletingProduct(product);
    setOpenDelete(true);
  };

  // Close Delete dialog
  const handleCloseDelete = () => {
    if (deleting) return;

    setOpenDelete(false);
    setDeletingProduct(null);
  };

  // Delete the selected product
  const handleDelete = async () => {
    if (!deletingProduct) return;

    try {
      setDeleting(true);

      // Check whether this product was added during this session
      const isLocallyAdded = localAddedProductIds.includes(deletingProduct.id);

      // Only send a delete request for products received from the API
      if (!isLocallyAdded) {
        await ProductService.deleteProduct(deletingProduct.id);
      }

      // Remove the product from the product list
      const updatedProducts = products.filter(
        (product) => product.id !== deletingProduct.id
      );

      setProducts(updatedProducts);

      // Remove its ID from the locally added product list
      const updatedLocalIds = localAddedProductIds.filter(
        (id) => id !== deletingProduct.id
      );

      setLocalAddedProductIds(updatedLocalIds);

      // Check how many products remain after searching
      const remainingFiltered = updatedProducts.filter((product) => {
        return (
          product.title.toLowerCase().includes(searchText.toLowerCase()) ||
          product.category.toLowerCase().includes(searchText.toLowerCase())
        );
      });

      // Find the last available page
      const totalPages = Math.ceil(remainingFiltered.length / rowsPerPage);
      const lastPage = totalPages > 0 ? totalPages - 1 : 0;

      // Move back a page if the current page is now empty
      if (page > lastPage) {
        setPage(lastPage);
      }

      setOpenDelete(false);
      setDeletingProduct(null);
    } catch {
      alert('Unable to delete product. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardLayout>
      <Box>
        <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
          Products
        </Typography>

        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Manage your products here.
        </Typography>

        {/* Show loading spinner while products are loading */}
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}>
            <CircularProgress />
          </Box>
        ) : error ? (
          // Show an error message if products cannot be loaded
          <Alert severity="error">{error}</Alert>
        ) : (
          <>
            {/* Product count and Add button */}
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                mb: 2,
              }}
            >
              <Typography variant="body2" color="text.secondary">
                Total Products: {filteredProducts.length}
              </Typography>

              <Button variant="contained" onClick={handleOpenAdd}>
                Add Product
              </Button>
            </Box>

            {/* Search products by name or category */}
            <TextField
              fullWidth
              placeholder="Search products by name or category..."
              value={searchText}
              onChange={(event) => {
                setSearchText(event.target.value);
                setPage(0);
              }}
              sx={{ mb: 2 }}
              slotProps={{
                input: {
                  startAdornment: (
                    <SearchIcon sx={{ mr: 1, color: 'text.secondary' }} />
                  ),
                },
              }}
            />

            {/* Products table */}
            <TableContainer component={Paper} sx={{ borderRadius: 3 }}>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell><strong>Image</strong></TableCell>
                    <TableCell><strong>Product Name</strong></TableCell>
                    <TableCell><strong>Category</strong></TableCell>
                    <TableCell><strong>Price</strong></TableCell>
                    <TableCell><strong>Stock</strong></TableCell>
                    <TableCell><strong>Actions</strong></TableCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {/* Show only the products belonging to the current page */}
                  {filteredProducts
                    .slice(
                      page * rowsPerPage,
                      page * rowsPerPage + rowsPerPage
                    )
                    .map((product) => (
                      <TableRow key={product.id} hover>
                        <TableCell>
                          {product.thumbnail && (
                            <Box
                              component="img"
                              src={product.thumbnail}
                              alt={product.title}
                              sx={{
                                width: 55,
                                height: 55,
                                objectFit: 'contain',
                                borderRadius: 2,
                              }}
                            />
                          )}
                        </TableCell>

                        <TableCell>{product.title}</TableCell>
                        <TableCell>{product.category}</TableCell>
                        <TableCell>${product.price.toFixed(2)}</TableCell>
                        <TableCell>{product.stock}</TableCell>

                        <TableCell>
                          <Tooltip title="Edit Product">
                            <IconButton
                              color="primary"
                              onClick={() => handleEdit(product)}
                            >
                              <EditIcon />
                            </IconButton>
                          </Tooltip>

                          <Tooltip title="Delete Product">
                            <IconButton
                              color="error"
                              onClick={() => handleOpenDelete(product)}
                            >
                              <DeleteIcon />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))}

                  {/* Show a message if no products match the search */}
                  {filteredProducts.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} align="center">
                        No products found.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>

              {/* Controls the table pages */}
              <TablePagination
                component="div"
                count={filteredProducts.length}
                page={page}
                rowsPerPage={rowsPerPage}
                rowsPerPageOptions={[10, 20, 50]}
                onPageChange={(_, newPage) => setPage(newPage)}
                onRowsPerPageChange={(event) => {
                  setRowsPerPage(Number(event.target.value));
                  setPage(0);
                }}
              />
            </TableContainer>
          </>
        )}

        {/* Categories dialog */}
        <Dialog
          open={openCategories}
          onClose={handleCloseCategories}
          fullWidth
          maxWidth="sm"
        >
          <DialogTitle sx={{ fontWeight: 'bold' }}>
            Manage Categories
          </DialogTitle>

          <DialogContent>
            <Typography color="text.secondary" variant="body2" sx={{ mb: 2 }}>
              Add or remove product categories.
            </Typography>

            <Box sx={{ display: 'flex', gap: 1, mb: 3 }}>
              <TextField
                fullWidth
                label="Category Name"
                placeholder="Enter category name"
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    handleAddCategory();
                  }
                }}
              />

              <Button variant="contained" onClick={handleAddCategory}>
                Add
              </Button>
            </Box>

            <Typography sx={{ fontWeight: 'bold' }}>
              Available Categories ({categories.length})
            </Typography>

            {categories.length === 0 ? (
              <Typography color="text.secondary">
                No categories available. Add your first category.
              </Typography>
            ) : (
              <Box>
                {categories.map((category) => (
                  <Box
                    key={category}
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      border: '1px solid',
                      borderColor: 'divider',
                      borderRadius: 2,
                      p: 1,
                      mb: 1,
                    }}
                  >
                    <Typography>{category}</Typography>

                    <Tooltip title="Delete Category">
                      <IconButton
                        color="error"
                        onClick={() => handleDeleteCategory(category)}
                      >
                        <DeleteIcon />
                      </IconButton>
                    </Tooltip>
                  </Box>
                ))}
              </Box>
            )}
          </DialogContent>

          <DialogActions sx={{ p: 2 }}>
            <Button onClick={handleCloseCategories} color="inherit">
              Close
            </Button>
          </DialogActions>
        </Dialog>

        {/* Add Product dialog */}
        <Dialog
          open={openAdd}
          onClose={handleCloseAdd}
          fullWidth
          maxWidth="sm"
        >
          <DialogTitle sx={{ fontWeight: 'bold' }}>
            Add New Product
          </DialogTitle>

          <DialogContent>
            <TextField
              fullWidth
              margin="normal"
              label="Product Name"
              name="title"
              value={formData.title}
              onChange={handleChange}
            />

            <TextField
              fullWidth
              margin="normal"
              label="Price"
              name="price"
              type="number"
              value={formData.price}
              onChange={handleChange}
            />

            <TextField
              fullWidth
              margin="normal"
              label="Category"
              name="category"
              value={formData.category}
              onChange={handleChange}
            />

            <TextField
              fullWidth
              margin="normal"
              label="Stock"
              name="stock"
              type="number"
              value={formData.stock}
              onChange={handleChange}
            />

            <TextField
              fullWidth
              margin="normal"
              label="Image URL (Optional)"
              placeholder="https://example.com/product-image.jpg"
              value={imageUrl}
              onChange={(event) => setImageUrl(event.target.value)}
              helperText="Paste a direct image URL to preview your product image."
            />

            {/* Show image preview when an image URL is entered */}
            {imageUrl.trim() && (
              <Box
                sx={{
                  mt: 2,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 1,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  Image Preview
                </Typography>

                <Box
                  component="img"
                  src={imageUrl}
                  alt="Product preview"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                  onLoad={(event) => {
                    event.currentTarget.style.display = 'block';
                  }}
                  sx={{
                    width: 130,
                    height: 130,
                    objectFit: 'contain',
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: 'divider',
                    p: 1,
                  }}
                />
              </Box>
            )}
          </DialogContent>

          <DialogActions sx={{ p: 2 }}>
            <Button onClick={handleCloseAdd} color="inherit" disabled={adding}>
              Cancel
            </Button>

            <Button
              variant="contained"
              onClick={handleAdd}
              disabled={adding}
            >
              {adding ? 'Adding...' : 'Add Product'}
            </Button>
          </DialogActions>
        </Dialog>

        {/* Edit Product dialog */}
        <Dialog
          open={openEdit}
          onClose={handleCloseEdit}
          fullWidth
          maxWidth="sm"
        >
          <DialogTitle sx={{ fontWeight: 'bold' }}>
            Edit Product
          </DialogTitle>

          <DialogContent>
            <TextField
              fullWidth
              margin="normal"
              label="Product Name"
              name="title"
              value={formData.title}
              onChange={handleChange}
            />

            <TextField
              fullWidth
              margin="normal"
              label="Price"
              name="price"
              type="number"
              value={formData.price}
              onChange={handleChange}
            />

            <TextField
              fullWidth
              margin="normal"
              label="Category"
              name="category"
              value={formData.category}
              onChange={handleChange}
            />

            <TextField
              fullWidth
              margin="normal"
              label="Stock"
              name="stock"
              type="number"
              value={formData.stock}
              onChange={handleChange}
            />
          </DialogContent>

          <DialogActions sx={{ p: 2 }}>
            <Button onClick={handleCloseEdit} color="inherit">
              Cancel
            </Button>

            <Button
              variant="contained"
              onClick={handleUpdate}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogActions>
        </Dialog>

        {/* Delete confirmation dialog */}
        <Dialog
          open={openDelete}
          onClose={handleCloseDelete}
          fullWidth
          maxWidth="xs"
        >
          <DialogTitle sx={{ fontWeight: 'bold' }}>
            Delete Product
          </DialogTitle>

          <DialogContent>
            <Typography>
              Are you sure you want to delete{' '}
              <strong>{deletingProduct?.title}</strong>?
            </Typography>

            <Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>
              This action cannot be undone.
            </Typography>
          </DialogContent>

          <DialogActions sx={{ p: 2 }}>
            <Button
              onClick={handleCloseDelete}
              color="inherit"
              disabled={deleting}
            >
              Cancel
            </Button>

            <Button
              variant="contained"
              color="error"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    </DashboardLayout>
  );
}

// Suspense is needed because this page uses useSearchParams().
export default function Products() {
  return (
    <Suspense fallback={null}>
      <ProductsContent />
    </Suspense>
  );
}
