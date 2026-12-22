import React, { useState } from 'react';
import { Edit3, Plus, Trash2, Upload, X } from 'lucide-react';
import type {
  CafeSettings,
  DishAddOn,
  DishCustomisationGroup,
  InventoryItem,
  MenuCategory,
  MenuItem,
  RecipeIngredientLink,
} from '../../types/models';
import { dbHelpers, generateId, uploadAssetFile } from '../../services/database';
import { CURATED_DISH_GALLERY, DISH_IMAGES } from '../../lib/defaultData';
import { SafeImage } from '../common/SafeImage';
import { VegIndicator } from '../common/VegIndicator';
import { formatMoney } from '../../lib/formatters';

interface OwnerMenuPanelProps {
  cafeId: string;
  settings: CafeSettings;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  inventory: InventoryItem[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OwnerMenuPanel: React.FC<OwnerMenuPanelProps> = ({
  cafeId,
  settings,
  categories,
  menuItems,
  inventory,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Dish Form State
  const [name, setName] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [price, setPrice] = useState('240');
  const [profitPerUnit, setProfitPerUnit] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [hasPortions, setHasPortions] = useState(false);
  const [halfPrice, setHalfPrice] = useState('');
  const [halfProfit, setHalfProfit] = useState('');
  const [fullPrice, setFullPrice] = useState('');
  const [fullProfit, setFullProfit] = useState('');
  const [halfCostPrice, setHalfCostPrice] = useState('');
  const [fullCostPrice, setFullCostPrice] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState<string>(DISH_IMAGES.espressoLatte);
  const [isVeg, setIsVeg] = useState(true);
  const [isBestseller, setIsBestseller] = useState(false);
  const [available, setAvailable] = useState(true);
  const [addOns, setAddOns] = useState<DishAddOn[]>([]);
  const [customisations, setCustomisations] = useState<DishCustomisationGroup[]>([]);
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredientLink[]>([]);

  // Quick Add-on & Recipe Inputs
  const [addonName, setAddonName] = useState('');
  const [addonPrice, setAddonPrice] = useState('45');
  const [custGroupName, setCustGroupName] = useState('');
  const [custOptionsCsv, setCustOptionsCsv] = useState('');
  const [recipeInvId, setRecipeInvId] = useState('');
  const [recipeCustomName, setRecipeCustomName] = useState('');
  const [recipeUnit, setRecipeUnit] = useState<InventoryItem['unit']>('g');
  const [recipeQty, setRecipeQty] = useState('20');
  const [pendingNewIngredients, setPendingNewIngredients] = useState<InventoryItem[]>([]);

  const openNewDishModal = () => {
    setEditingDish(null);
    setName('');
    setCategoryName(categories[0]?.name || '');
    setPrice('250');
    setProfitPerUnit('120');
    setCostPrice('');
    setHasPortions(false);
    setHalfPrice('');
    setHalfProfit('');
    setFullPrice('250');
    setFullProfit('120');
    setHalfCostPrice('');
    setFullCostPrice('');
    setDescription('');
    setImageUrl(DISH_IMAGES.espressoLatte);
    setIsVeg(true);
    setIsBestseller(false);
    setAvailable(true);
    setAddOns([]);
    setCustomisations([]);
    setRecipeIngredients([]);
    setPendingNewIngredients([]);
    setRecipeInvId('');
    setRecipeCustomName('');
    setRecipeQty('20');
    setModalOpen(true);
  };

  const openEditDishModal = (dish: MenuItem) => {
    setEditingDish(dish);
    setName(dish.name);
    const existingCat = categories.find((c) => c.id === dish.categoryId);
    setCategoryName(existingCat?.name || '');
    setPrice(String(dish.price));
    const computedProfit =
      dish.profitPerUnit !== undefined
        ? dish.profitPerUnit
        : dish.costPrice !== undefined
        ? Math.max(0, dish.price - dish.costPrice)
        : '';
    setProfitPerUnit(computedProfit === '' ? '' : String(computedProfit));
    setCostPrice(dish.costPrice !== undefined ? String(dish.costPrice) : '');
    setHasPortions(Boolean(dish.hasPortions));
    setHalfPrice(dish.halfPrice !== undefined ? String(dish.halfPrice) : '');
    setHalfProfit(dish.halfProfit !== undefined ? String(dish.halfProfit) : '');
    setFullPrice(dish.fullPrice !== undefined ? String(dish.fullPrice) : String(dish.price));
    setFullProfit(dish.fullProfit !== undefined ? String(dish.fullProfit) : (computedProfit === '' ? '' : String(computedProfit)));
    setHalfCostPrice(dish.halfCostPrice !== undefined ? String(dish.halfCostPrice) : '');
    setFullCostPrice(dish.fullCostPrice !== undefined ? String(dish.fullCostPrice) : String(dish.costPrice || ''));
    setDescription(dish.description);
    setImageUrl(dish.imageUrl);
    setIsVeg(dish.isVeg);
    setIsBestseller(dish.isBestseller);
    setAvailable(dish.available);
    setAddOns(dish.addOns || []);
    setCustomisations(dish.customisations || []);
    setRecipeIngredients(dish.recipeIngredients || []);
    setPendingNewIngredients([]);
    setRecipeInvId('');
    setRecipeCustomName('');
    setRecipeQty('20');
    setModalOpen(true);
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    const cat: MenuCategory = {
      id: generateId('cat'),
      cafeId,
      name: newCategoryName.trim(),
      sortOrder: categories.length + 1,
      active: true,
      createdAt: new Date().toISOString(),
    };
    await dbHelpers.saveCategory(cat);
    setNewCategoryName('');
    onToast(`Category "${cat.name}" added.`);
  };

  const handleDeleteCategory = async (cat: MenuCategory) => {
    await dbHelpers.deleteCategory(cat.id);
    if (selectedCat === cat.id) setSelectedCat('all');
    onToast(`Category "${cat.name}" removed.`);
  };

  const handleUploadDishPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await uploadAssetFile(file, `menu/${cafeId}`);
      if (uploaded) {
        setImageUrl(uploaded);
        onToast('Dish photo ready. Save dish to apply.');
      }
    } catch {
      onToast('Could not process uploaded dish photo.', 'error');
    }
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCat = categoryName.trim();
    if (!name.trim() || !trimmedCat) {
      onToast('Please enter dish name and type a menu category.', 'error');
      return;
    }
    const now = new Date().toISOString();

    // Match existing category case-insensitively OR auto-create new typed category
    let resolvedCategoryId = categories.find(
      (c) => c.name.trim().toLowerCase() === trimmedCat.toLowerCase()
    )?.id;

    if (!resolvedCategoryId) {
      const newCat: MenuCategory = {
        id: generateId('cat'),
        cafeId,
        name: trimmedCat,
        sortOrder: categories.length + 1,
        active: true,
        createdAt: now,
      };
      resolvedCategoryId = newCat.id;
      await dbHelpers.saveCategory(newCat);
    }

    const numericPrice = hasPortions
      ? Math.max(0, Number(fullPrice) || Number(price) || 0)
      : Math.max(0, Number(price) || 0);
    const numericProfit =
      profitPerUnit.trim() !== '' ? Math.max(0, Number(profitPerUnit) || 0) : undefined;
    const numericCost = costPrice.trim() ? Math.max(0, Number(costPrice) || 0) : undefined;
    const numericHalfPrice = hasPortions && halfPrice.trim() !== '' ? Math.max(0, Number(halfPrice) || 0) : undefined;
    const numericFullPrice = hasPortions ? Math.max(0, Number(fullPrice) || numericPrice) : undefined;
    const numericHalfProfit = hasPortions && halfProfit.trim() !== '' ? Math.max(0, Number(halfProfit) || 0) : undefined;
    const numericFullProfit = hasPortions && fullProfit.trim() !== '' ? Math.max(0, Number(fullProfit) || 0) : numericProfit;

    const record: MenuItem = {
      id: editingDish?.id || generateId('item'),
      cafeId,
      categoryId: resolvedCategoryId,
      name: name.trim(),
      description: description.trim(),
      price: numericPrice,
      profitPerUnit: numericProfit,
      costPrice: numericCost,
      hasPortions,
      halfPrice: numericHalfPrice,
      fullPrice: numericFullPrice,
      halfProfit: numericHalfProfit,
      fullProfit: numericFullProfit,
      halfCostPrice: hasPortions && halfCostPrice ? Math.max(0, Number(halfCostPrice) || 0) : undefined,
      fullCostPrice: hasPortions && fullCostPrice ? Math.max(0, Number(fullCostPrice) || 0) : undefined,
      imageUrl,
      isVeg,
      isBestseller,
      available,
      addOns,
      customisations,
      recipeIngredients,
      createdAt: editingDish?.createdAt || now,
      updatedAt: now,
    };
    setModalOpen(false);
    await Promise.all([
      ...pendingNewIngredients.map((inv) => dbHelpers.saveInventory(inv)),
      dbHelpers.saveMenuItem(record),
    ]);
    setPendingNewIngredients([]);
    onToast(editingDish ? `Updated "${record.name}".` : `Added "${record.name}" to "${trimmedCat}".`);
  };

  const toggleAvailability = async (dish: MenuItem) => {
    await dbHelpers.saveMenuItem({ ...dish, available: !dish.available });
    onToast(`${dish.name} marked ${!dish.available ? 'Available' : 'Sold Out'}.`);
  };

  const toggleBestseller = async (dish: MenuItem) => {
    await dbHelpers.saveMenuItem({ ...dish, isBestseller: !dish.isBestseller });
    onToast(`${dish.name} bestseller status updated.`);
  };

  const handleDeleteDish = async (dish: MenuItem) => {
    await dbHelpers.deleteMenuItem(dish.id);
    onToast(`Removed "${dish.name}" from menu.`);
  };

  const visibleDishes =
    selectedCat === 'all'
      ? menuItems
      : menuItems.filter((item) => item.categoryId === selectedCat);

  return (
    <div className="space-y-6">
      {/* Category Management Row */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Menu Categories & Square Dish Grid
            </h3>
            <p className="text-xs text-[#8B654B]">
              Every edit publishes immediately to your permanent QR menu URL.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewDishModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Dish
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setSelectedCat('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              selectedCat === 'all'
                ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                : 'bg-[#FAF6F0] text-[#6B472E] border border-[#E8DFD3]'
            }`}
          >
            All ({menuItems.length})
          </button>
          {categories.map((cat) => (
            <div
              key={cat.id}
              className={`inline-flex items-center rounded-lg border text-xs ${
                selectedCat === cat.id
                  ? 'bg-[#4A2E1B] text-[#FAF6F0] border-[#4A2E1B]'
                  : 'bg-[#FAF6F0] text-[#6B472E] border-[#E8DFD3]'
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedCat(cat.id)}
                className="px-3 py-1.5 font-semibold cursor-pointer"
              >
                {cat.name} ({menuItems.filter((m) => m.categoryId === cat.id).length})
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCategory(cat)}
                aria-label={`Delete ${cat.name}`}
                className="pr-2 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddCategory} className="flex gap-2 pt-2 border-t border-[#F2EAE0]">
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="New category name (e.g., Matcha Bar, Sandwiches)"
            className="flex-1 max-w-xs rounded-lg border border-[#E8DFD3] px-3 py-1.5 text-xs focus:outline-none focus:border-[#4A2E1B]"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-lg bg-[#F2EAE0] text-[#4A2E1B] text-xs font-semibold hover:bg-[#E8DFD3] cursor-pointer"
          >
            Add Category
          </button>
        </form>
      </div>

      {/* Square Dish Management Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {visibleDishes.map((dish) => {
          const catName = categories.find((c) => c.id === dish.categoryId)?.name || 'Uncategorised';
          return (
            <div
              key={dish.id}
              className="bg-white border border-[#E8DFD3] rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="relative aspect-square bg-[#F2EAE0]">
                <SafeImage
                  src={dish.imageUrl}
                  alt={dish.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <div className="flex items-center gap-1.5">
                    <VegIndicator isVeg={dish.isVeg} />
                    <span className="text-[#8B654B] truncate">{catName}</span>
                  </div>
                  <span className="font-mono font-semibold text-[#2C1E16] tabular-nums">
                    {formatMoney(dish.price, sym)}
                  </span>
                </div>
                <h4 className="font-semibold text-sm text-[#2C1E16] line-clamp-1">{dish.name}</h4>
                <p className="text-xs text-[#6B472E] mt-1 line-clamp-2 flex-1">
                  {dish.description}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8B654B]">
                  {dish.profitPerUnit !== undefined ? (
                    <span className="font-mono text-[#2E6F4E] font-medium">
                      Profit: {formatMoney(dish.profitPerUnit, sym)}
                      {dish.price > 0 ? ` (${Math.round((dish.profitPerUnit / dish.price) * 100)}%)` : ''}
                    </span>
                  ) : dish.costPrice !== undefined && dish.price > 0 ? (
                    <span className="font-mono text-[#2E6F4E] font-medium">
                      Profit: {formatMoney(dish.price - dish.costPrice, sym)} (
                      {Math.round(((dish.price - dish.costPrice) / dish.price) * 100)}%)
                    </span>
                  ) : null}
                  {dish.hasPortions && (
                    <span className="font-mono text-[#4A2E1B] font-medium">
                      · H:{formatMoney(dish.halfPrice || 0, sym)} / F:{formatMoney(dish.fullPrice || dish.price, sym)}
                    </span>
                  )}
                  <span>
                    · {dish.recipeIngredients?.length || 0} recipe item
                    {(dish.recipeIngredients?.length || 0) === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="mt-2.5 pt-2.5 border-t border-[#F2EAE0] flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => toggleAvailability(dish)}
                    className={`font-semibold cursor-pointer ${
                      dish.available ? 'text-[#2E6F4E]' : 'text-[#9B3426]'
                    }`}
                  >
                    {dish.available ? 'In Stock' : 'Sold Out'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBestseller(dish)}
                    className={`font-medium cursor-pointer ${
                      dish.isBestseller ? 'text-[#7A5238]' : 'text-[#A08672]'
                    }`}
                  >
                    {dish.isBestseller ? '★ Bestseller' : 'Mark Bestseller'}
                  </button>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditDishModal(dish)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteDish(dish)}
                    aria-label={`Delete ${dish.name}`}
                    className="p-2 rounded-lg border border-[#E7B8B2] text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Dish Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/55 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] bg-[#FAF6F0] rounded-2xl border border-[#E8DFD3] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-white border-b border-[#E8DFD3] flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#2C1E16]">
                {editingDish ? `Edit ${editingDish.name}` : 'Add New Menu Dish'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#6B472E] hover:bg-[#F2EAE0]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              id="dish-editor-form"
              onSubmit={handleSaveDish}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Dish Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Paneer Tikka Wrap"
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Category (type your own) *
                  </label>
                  <input
                    type="text"
                    required
                    list="cafe-categories-list"
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                    placeholder="e.g., Specialty Coffee, Momos, Shakes"
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  />
                  <datalist id="cafe-categories-list">
                    {categories.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                  <p className="text-[11px] text-[#8B654B] mt-1">
                    Type a new category name to create it automatically, or pick a suggestion.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Selling Price ({sym}) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={price}
                    onChange={(e) => {
                      setPrice(e.target.value);
                      if (!fullPrice || fullPrice === price) setFullPrice(e.target.value);
                    }}
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E6F4E] mb-1">
                    Profit per Dish ({sym}) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={profitPerUnit}
                    onChange={(e) => {
                      setProfitPerUnit(e.target.value);
                      if (!fullProfit || fullProfit === profitPerUnit) setFullProfit(e.target.value);
                    }}
                    placeholder="How much profit you earn per dish"
                    className="w-full rounded-lg bg-white border border-[#CFE4D7] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#2E6F4E]"
                  />
                  {Number(price) > 0 && profitPerUnit !== '' && (
                    <p className="text-[11px] font-mono text-[#2E6F4E] mt-1">
                      Margin: {Math.round(((Number(profitPerUnit) || 0) / Number(price)) * 100)}% per dish sold
                    </p>
                  )}
                </div>

                {/* Prominent Half / Full Portion Toggle */}
                <div className="sm:col-span-2 bg-[#FDFBF7] border border-[#E8DFD3] rounded-xl p-3.5 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold text-[#2C1E16]">
                        Half / Full Portion Pricing
                      </p>
                      <p className="text-[11px] text-[#8B654B]">
                        Turn on to set separate prices & profit for Half and Full plates/cups.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={hasPortions}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setHasPortions(checked);
                        if (checked) {
                          if (!fullPrice) setFullPrice(price);
                          if (!fullProfit && profitPerUnit) setFullProfit(profitPerUnit);
                          if (!halfPrice && Number(price) > 0) setHalfPrice(String(Math.round(Number(price) * 0.6)));
                          if (!halfProfit && Number(profitPerUnit) > 0) setHalfProfit(String(Math.round(Number(profitPerUnit) * 0.55)));
                        }
                      }}
                      className="w-4 h-4 accent-[#4A2E1B]"
                    />
                  </label>

                  {hasPortions && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E8DFD3]">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6B472E] mb-1">
                          Half Price ({sym})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={halfPrice}
                          onChange={(e) => setHalfPrice(e.target.value)}
                          placeholder="e.g. 150"
                          className="w-full rounded-lg bg-white border border-[#E8DFD3] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#2E6F4E] mb-1">
                          Half Profit ({sym})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={halfProfit}
                          onChange={(e) => setHalfProfit(e.target.value)}
                          placeholder="e.g. 70"
                          className="w-full rounded-lg bg-white border border-[#CFE4D7] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6B472E] mb-1">
                          Full Price ({sym})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={fullPrice}
                          onChange={(e) => setFullPrice(e.target.value)}
                          placeholder="e.g. 260"
                          className="w-full rounded-lg bg-white border border-[#E8DFD3] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#2E6F4E] mb-1">
                          Full Profit ({sym})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={fullProfit}
                          onChange={(e) => setFullProfit(e.target.value)}
                          placeholder="e.g. 130"
                          className="w-full rounded-lg bg-white border border-[#CFE4D7] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-[#2C1E16]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isVeg}
                      onChange={(e) => setIsVeg(e.target.checked)}
                      className="accent-[#2E6F4E]"
                    />
                    Vegetarian
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isBestseller}
                      onChange={(e) => setIsBestseller(e.target.checked)}
                      className="accent-[#4A2E1B]"
                    />
                    Bestseller
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={available}
                      onChange={(e) => setAvailable(e.target.checked)}
                      className="accent-[#2E6F4E]"
                    />
                    Available
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                />
              </div>

              {/* Square Photo Upload / Picker */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-3.5 flex items-center gap-4">
                <SafeImage
                  src={imageUrl}
                  alt="Dish preview"
                  className="w-16 h-16 rounded-xl object-cover border border-[#E8DFD3] shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF6F0] border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Square Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleUploadDishPhoto}
                      />
                    </label>
                    <select
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      className="text-xs rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 bg-white"
                    >
                      {CURATED_DISH_GALLERY.map((g) => (
                        <option key={g.url} value={g.url}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Add-ons Builder */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#6B472E]">Add-ons</p>
                {addOns.map((ao) => (
                  <div
                    key={ao.id}
                    className="flex items-center justify-between text-xs bg-[#FAF6F0] px-3 py-1.5 rounded-lg"
                  >
                    <span>
                      {ao.name} (+{formatMoney(ao.price, sym)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddOns((prev) => prev.filter((x) => x.id !== ao.id))}
                      className="text-[#9B3426] font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={addonName}
                    onChange={(e) => setAddonName(e.target.value)}
                    placeholder="Add-on name (e.g. Extra Espresso Shot)"
                    className="flex-1 rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={addonPrice}
                    onChange={(e) => setAddonPrice(e.target.value)}
                    placeholder="Price"
                    className="w-20 rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!addonName.trim()) return;
                      setAddOns((prev) => [
                        ...prev,
                        { id: generateId('ao'), name: addonName.trim(), price: Number(addonPrice) || 0 },
                      ]);
                      setAddonName('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F2EAE0] text-[#4A2E1B] text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Customisation Groups Builder */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#6B472E]">
                  Customisations (e.g., Milk Choice: Whole:0, Oat:65)
                </p>
                {customisations.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between text-xs bg-[#FAF6F0] px-3 py-1.5 rounded-lg"
                  >
                    <span>
                      <strong>{g.name}:</strong>{' '}
                      {g.options.map((o) => `${o.label} (+${o.priceDelta})`).join(', ')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomisations((prev) => prev.filter((x) => x.id !== g.id))
                      }
                      className="text-[#9B3426] font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={custGroupName}
                    onChange={(e) => setCustGroupName(e.target.value)}
                    placeholder="Group (e.g., Size)"
                    className="sm:col-span-4 rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={custOptionsCsv}
                    onChange={(e) => setCustOptionsCsv(e.target.value)}
                    placeholder="Regular:0, Large:50"
                    className="sm:col-span-6 rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!custGroupName.trim() || !custOptionsCsv.trim()) return;
                      const options = custOptionsCsv.split(',').map((part) => {
                        const [label, delta] = part.split(':');
                        return {
                          id: generateId('opt'),
                          label: (label || '').trim(),
                          priceDelta: Number(delta) || 0,
                        };
                      });
                      setCustomisations((prev) => [
                        ...prev,
                        { id: generateId('cg'), name: custGroupName.trim(), required: true, options },
                      ]);
                      setCustGroupName('');
                      setCustOptionsCsv('');
                    }}
                    className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-[#F2EAE0] text-[#4A2E1B] text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Recipe Ingredients for Auto Inventory Deduction (ALWAYS visible!) */}
              <div className="bg-white border border-[#CFE4D7] rounded-xl p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-[#2E6F4E]">
                    Recipe Ingredients & Quantity Used per Dish
                  </p>
                  <p className="text-[11px] text-[#8B654B] mt-0.5">
                    Pick an existing stock item or type a new ingredient name. Quantities auto-deduct
                    from Inventory whenever an order is accepted (Half portions deduct 0.5×).
                  </p>
                </div>

                {recipeIngredients.length > 0 && (
                  <div className="space-y-1.5">
                    {recipeIngredients.map((ri, idx) => (
                      <div
                        key={`${ri.inventoryItemId}_${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F3F9F5] border border-[#CFE4D7] px-3 py-2 rounded-lg"
                      >
                        <span className="font-medium text-[#2C1E16]">{ri.ingredientName}</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0.01}
                            step="any"
                            value={ri.quantityPerUnit}
                            onChange={(e) => {
                              const nextQty = Math.max(0.01, Number(e.target.value) || 0);
                              setRecipeIngredients((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, quantityPerUnit: nextQty } : item
                                )
                              );
                            }}
                            aria-label={`Quantity for ${ri.ingredientName}`}
                            className="w-20 rounded border border-[#CFE4D7] bg-white px-2 py-1 text-xs font-mono text-right"
                          />
                          <span className="font-mono text-[#6B472E] min-w-[28px]">{ri.unit}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRecipeIngredients((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-[#9B3426] font-semibold cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {inventory.length > 0 && (
                    <select
                      value={recipeInvId}
                      onChange={(e) => {
                        setRecipeInvId(e.target.value);
                        const match = inventory.find((i) => i.id === e.target.value);
                        if (match) {
                          setRecipeCustomName('');
                          setRecipeUnit(match.unit);
                        }
                      }}
                      className="w-full rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs bg-white"
                    >
                      <option value="">Choose from Inventory stock (or type new below)...</option>
                      {inventory.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.name} — In stock: {inv.currentStock} {inv.unit}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={recipeCustomName}
                      onChange={(e) => {
                        setRecipeCustomName(e.target.value);
                        if (e.target.value.trim()) setRecipeInvId('');
                      }}
                      placeholder={
                        inventory.length > 0
                          ? 'Or type new ingredient (e.g. Milk, Cheese)'
                          : 'Ingredient name (e.g. Milk, Coffee Beans, Flour)'
                      }
                      className="col-span-5 rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-xs bg-white"
                    />
                    <input
                      type="number"
                      min={0.01}
                      step="any"
                      value={recipeQty}
                      onChange={(e) => setRecipeQty(e.target.value)}
                      placeholder="Qty"
                      className="col-span-2 rounded-lg border border-[#E8DFD3] px-2 py-1.5 text-xs font-mono bg-white"
                    />
                    <select
                      value={recipeUnit}
                      onChange={(e) => setRecipeUnit(e.target.value as InventoryItem['unit'])}
                      disabled={Boolean(recipeInvId)}
                      className="col-span-2 rounded-lg border border-[#E8DFD3] px-1.5 py-1.5 text-xs bg-white disabled:opacity-60"
                    >
                      <option value="g">g</option>
                      <option value="kg">kg</option>
                      <option value="ml">ml</option>
                      <option value="L">L</option>
                      <option value="pcs">pcs</option>
                      <option value="pack">pack</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const qtyNum = Math.max(0.01, Number(recipeQty) || 0);
                        if (qtyNum <= 0) {
                          onToast('Enter a valid ingredient quantity.', 'error');
                          return;
                        }
                        if (recipeInvId) {
                          const inv = inventory.find((i) => i.id === recipeInvId);
                          if (!inv) return;
                          setRecipeIngredients((prev) => [
                            ...prev,
                            {
                              inventoryItemId: inv.id,
                              ingredientName: inv.name,
                              quantityPerUnit: qtyNum,
                              unit: inv.unit,
                            },
                          ]);
                          setRecipeInvId('');
                          setRecipeQty('20');
                          return;
                        }
                        const cleanName = recipeCustomName.trim();
                        if (!cleanName) {
                          onToast('Select an ingredient or type an ingredient name.', 'error');
                          return;
                        }
                        const existingInv = [...inventory, ...pendingNewIngredients].find(
                          (i) => i.name.trim().toLowerCase() === cleanName.toLowerCase()
                        );
                        if (existingInv) {
                          setRecipeIngredients((prev) => [
                            ...prev,
                            {
                              inventoryItemId: existingInv.id,
                              ingredientName: existingInv.name,
                              quantityPerUnit: qtyNum,
                              unit: existingInv.unit,
                            },
                          ]);
                        } else {
                          const newInv: InventoryItem = {
                            id: generateId('inv'),
                            cafeId,
                            name: cleanName,
                            category: 'Recipe Ingredients',
                            unit: recipeUnit,
                            currentStock: 0,
                            reorderLevel: 100,
                            unitCost: 0,
                            history: [],
                            updatedAt: new Date().toISOString(),
                          };
                          setPendingNewIngredients((prev) => [...prev, newInv]);
                          setRecipeIngredients((prev) => [
                            ...prev,
                            {
                              inventoryItemId: newInv.id,
                              ingredientName: newInv.name,
                              quantityPerUnit: qtyNum,
                              unit: newInv.unit,
                            },
                          ]);
                        }
                        setRecipeCustomName('');
                        setRecipeQty('20');
                      }}
                      className="col-span-3 px-3 py-1.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                    >
                      + Add Ingredient
                    </button>
                  </div>
                </div>
              </div>
            </form>

            <div className="px-5 py-3.5 bg-white border-t border-[#E8DFD3] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#6B472E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="dish-editor-form"
                className="px-5 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
              >
                Save Dish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
