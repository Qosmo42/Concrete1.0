import React, { useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import type { CafeSettings, InventoryItem, Supplier } from '../../types/models';
import { dbHelpers, generateId, patchDocument } from '../../services/database';
import { formatDateTime, formatMoney } from '../../lib/formatters';

interface OwnerInventoryPanelProps {
  cafeId: string;
  settings: CafeSettings;
  inventory: InventoryItem[];
  suppliers: Supplier[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OwnerInventoryPanel: React.FC<OwnerInventoryPanelProps> = ({
  cafeId,
  settings,
  inventory,
  suppliers,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const [subTab, setSubTab] = useState<'stock' | 'suppliers' | 'history'>('stock');
  const [catFilter, setCatFilter] = useState('All');

  // New Ingredient Form
  const [itemName, setItemName] = useState('');
  const [itemCat, setItemCat] = useState('Coffee');
  const [itemUnit, setItemUnit] = useState<InventoryItem['unit']>('g');
  const [itemStock, setItemStock] = useState('1000');
  const [itemReorder, setItemReorder] = useState('300');
  const [itemCost, setItemCost] = useState('1');
  const [itemSupplierId, setItemSupplierId] = useState('');

  // Quick Stock Adjustment (Purchase or Wastage)
  const [adjustItemId, setAdjustItemId] = useState('');
  const [adjustType, setAdjustType] = useState<'purchase' | 'wastage'>('purchase');
  const [adjustQty, setAdjustQty] = useState('500');
  const [adjustNote, setAdjustNote] = useState('');

  // New Supplier Form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supCategory, setSupCategory] = useState('Ingredients');

  const lowStock = inventory.filter((i) => i.currentStock <= i.reorderLevel);

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    const sup = suppliers.find((s) => s.id === itemSupplierId);
    const now = new Date().toISOString();
    const record: InventoryItem = {
      id: generateId('inv'),
      cafeId,
      name: itemName.trim(),
      category: itemCat.trim() || 'Raw Material',
      unit: itemUnit,
      currentStock: Math.max(0, Number(itemStock) || 0),
      reorderLevel: Math.max(0, Number(itemReorder) || 0),
      unitCost: Math.max(0, Number(itemCost) || 0),
      supplierId: sup?.id,
      supplierName: sup?.name,
      history: [
        {
          id: generateId('sh'),
          type: 'purchase',
          quantityDelta: Math.max(0, Number(itemStock) || 0),
          note: 'Opening stock',
          timestamp: now,
        },
      ],
      updatedAt: now,
    };
    await dbHelpers.saveInventory(record);
    setItemName('');
    onToast(`Added ${record.name} to inventory.`);
  };

  const handleStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = inventory.find((i) => i.id === adjustItemId);
    const qty = Math.abs(Number(adjustQty) || 0);
    if (!target || qty <= 0) {
      onToast('Select an ingredient and enter a positive quantity.', 'error');
      return;
    }
    const delta = adjustType === 'purchase' ? qty : -qty;
    const nextStock = Math.max(0, Number((target.currentStock + delta).toFixed(2)));
    const entry = {
      id: generateId('sh'),
      type: adjustType,
      quantityDelta: delta,
      note: adjustNote.trim() || (adjustType === 'purchase' ? 'Supplier purchase' : 'Logged wastage'),
      timestamp: new Date().toISOString(),
    };

    await patchDocument('inventory', target.id, {
      currentStock: nextStock,
      history: [entry, ...(target.history || [])].slice(0, 50),
    });
    setAdjustNote('');
    onToast(
      adjustType === 'purchase'
        ? `Added +${qty} ${target.unit} of ${target.name}.`
        : `Logged wastage of ${qty} ${target.unit} for ${target.name}.`
    );
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    const sup: Supplier = {
      id: generateId('sup'),
      cafeId,
      name: supName.trim(),
      contactPerson: supContact.trim() || 'Accounts Desk',
      phone: supPhone.trim(),
      category: supCategory.trim() || 'Raw Materials',
      balancePayable: 0,
      createdAt: new Date().toISOString(),
    };
    await dbHelpers.saveSupplier(sup);
    setSupName('');
    setSupContact('');
    setSupPhone('');
    onToast(`Supplier "${sup.name}" saved.`);
  };

  const toggleAutoDeduct = async () => {
    await patchDocument('cafeSettings', settings.id, {
      autoDeductInventory: !settings.autoDeductInventory,
    });
    onToast(
      !settings.autoDeductInventory
        ? 'Recipe-based stock deduction enabled.'
        : 'Recipe-based stock deduction paused.'
    );
  };

  const categories = ['All', ...Array.from(new Set(inventory.map((i) => i.category)))];
  const visibleInventory =
    catFilter === 'All' ? inventory : inventory.filter((i) => i.category === catFilter);

  const quickAdjustStock = async (item: InventoryItem, delta: number, note: string) => {
    const nextStock = Math.max(0, Number((item.currentStock + delta).toFixed(2)));
    await patchDocument('inventory', item.id, {
      currentStock: nextStock,
      history: [
        {
          id: generateId('sh'),
          type: (delta >= 0 ? 'manual_adjustment' : 'wastage') as 'manual_adjustment' | 'wastage',
          quantityDelta: delta,
          note,
          timestamp: new Date().toISOString(),
        },
        ...(item.history || []),
      ].slice(0, 50),
    });
    onToast(`${item.name} updated to ${nextStock} ${item.unit}.`);
  };

  const allHistory = inventory
    .flatMap((item) =>
      (item.history || []).map((h) => ({
        ...h,
        itemName: item.name,
        unit: item.unit,
      }))
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return (
    <div className="space-y-6">
      {/* Sub-navigation + Recipe Deduction Toggle */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex p-1 bg-[#FAF6F0] rounded-lg border border-[#E8DFD3]">
          {[
            { id: 'stock', label: `Raw Materials (${inventory.length})` },
            { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
            { id: 'history', label: 'Stock History' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                subTab === t.id ? 'bg-[#4A2E1B] text-[#FAF6F0]' : 'text-[#6B472E]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#2C1E16] cursor-pointer">
          <input
            type="checkbox"
            checked={settings.autoDeductInventory}
            onChange={toggleAutoDeduct}
            className="accent-[#2E6F4E] w-4 h-4"
          />
          Auto-deduct recipe stock when orders are accepted
        </label>
      </div>

      {/* Low Stock Alert Banner */}
      {lowStock.length > 0 && (
        <div className="bg-[#FFF9F2] border border-[#EAD4BA] rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-[#7A4419]">
            <p className="font-semibold">Low Stock Alerts ({lowStock.length} items)</p>
            <p className="mt-0.5">
              {lowStock
                .map((i) => `${i.name} (${i.currentStock} ${i.unit} left / min ${i.reorderLevel})`)
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      {subTab === 'stock' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Inventory Table */}
          <div className="xl:col-span-8 bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
            <div className="p-3 border-b border-[#E8DFD3] flex flex-wrap gap-1.5 bg-[#FDFBF7]">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    catFilter === cat
                      ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                      : 'bg-white border border-[#E8DFD3] text-[#6B472E]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                    <th className="py-3 px-4 font-semibold">Ingredient</th>
                    <th className="py-3 px-4 font-semibold">Supplier</th>
                    <th className="py-3 px-4 font-semibold text-right">Stock</th>
                    <th className="py-3 px-4 font-semibold text-right">Quick Adjust</th>
                    <th className="py-3 px-4 font-semibold text-right">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2EAE0]">
                  {visibleInventory.map((item) => {
                    const isLow = item.currentStock <= item.reorderLevel;
                    const step = item.unit === 'g' || item.unit === 'ml' ? 100 : 1;
                    return (
                      <tr key={item.id} className="hover:bg-[#FDFBF7]">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#2C1E16]">{item.name}</p>
                          <p className="text-xs text-[#8B654B]">
                            {item.category} · Min {item.reorderLevel} {item.unit}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6B472E]">
                          {item.supplierName || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                          {item.currentStock} {item.unit}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => quickAdjustStock(item, -step, 'Quick deduction')}
                              className="px-2 py-1 rounded border border-[#E8DFD3] text-[11px] font-mono hover:bg-[#FAF6F0] cursor-pointer"
                            >
                              -{step}
                            </button>
                            <button
                              type="button"
                              onClick={() => quickAdjustStock(item, step, 'Quick restock')}
                              className="px-2 py-1 rounded border border-[#CFE4D7] bg-[#F3F9F5] text-[#23593D] text-[11px] font-mono hover:bg-[#E8F3EC] cursor-pointer"
                            >
                              +{step}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                quickAdjustStock(item, -item.currentStock, 'Marked out of stock')
                              }
                              className="px-1.5 py-1 rounded border border-[#E7B8B2] text-[#9B3426] text-[10px] font-semibold hover:bg-[#FFF5F5] cursor-pointer"
                            >
                              Out
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-semibold">
                          <span className={isLow ? 'text-[#9B3426]' : 'text-[#2E6F4E]'}>
                            {item.currentStock === 0
                              ? 'Out of Stock'
                              : isLow
                              ? 'Low Stock'
                              : 'Healthy'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => dbHelpers.deleteInventory(item.id)}
                            aria-label={`Delete ${item.name}`}
                            className="p-1.5 text-[#9B3426] hover:bg-[#FFF5F5] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Action Forms: Purchase / Wastage + Add Ingredient */}
          <div className="xl:col-span-4 space-y-5">
            <form
              onSubmit={handleStockMovement}
              className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3"
            >
              <h4 className="font-display text-base font-semibold text-[#2C1E16]">
                Record Purchase / Wastage
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustType('purchase')}
                  className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                    adjustType === 'purchase'
                      ? 'bg-[#2E6F4E] text-white border-[#2E6F4E]'
                      : 'bg-[#FAF6F0] text-[#4A2E1B] border-[#E8DFD3]'
                  }`}
                >
                  + Purchase In
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustType('wastage')}
                  className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                    adjustType === 'wastage'
                      ? 'bg-[#9B3426] text-white border-[#9B3426]'
                      : 'bg-[#FAF6F0] text-[#4A2E1B] border-[#E8DFD3]'
                  }`}
                >
                  − Log Wastage
                </button>
              </div>
              <select
                required
                value={adjustItemId}
                onChange={(e) => setAdjustItemId(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs bg-white"
              >
                <option value="">Select ingredient...</option>
                {inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.currentStock} {i.unit})
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min={0.1}
                step="any"
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                placeholder="Quantity"
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
              />
              <input
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="Invoice # or wastage reason..."
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
              >
                Update Stock
              </button>
            </form>

            <form
              onSubmit={handleAddIngredient}
              className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3"
            >
              <h4 className="font-display text-base font-semibold text-[#2C1E16]">
                Add Raw Material
              </h4>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Ingredient name (e.g., Matcha Powder)"
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={itemCat}
                  onChange={(e) => setItemCat(e.target.value)}
                  placeholder="Category"
                  className="rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
                />
                <select
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value as InventoryItem['unit'])}
                  className="rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs bg-white"
                >
                  {['g', 'kg', 'ml', 'L', 'pcs', 'pack'].map((u) => (
                    <option key={u} value={u}>
                      Unit: {u}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  value={itemStock}
                  onChange={(e) => setItemStock(e.target.value)}
                  placeholder="Stock"
                  className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs font-mono"
                />
                <input
                  type="number"
                  value={itemReorder}
                  onChange={(e) => setItemReorder(e.target.value)}
                  placeholder="Min Alert"
                  className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  value={itemCost}
                  onChange={(e) => setItemCost(e.target.value)}
                  placeholder={`Cost/${itemUnit}`}
                  className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <select
                value={itemSupplierId}
                onChange={(e) => setItemSupplierId(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs bg-white"
              >
                <option value="">Assign Supplier (optional)</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Ingredient
              </button>
            </form>
          </div>
        </div>
      )}

      {subTab === 'suppliers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-[#E8DFD3] rounded-xl divide-y divide-[#F2EAE0]">
            {suppliers.map((sup) => (
              <div key={sup.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-sm text-[#2C1E16]">{sup.name}</p>
                  <p className="text-xs text-[#6B472E]">
                    {sup.contactPerson} · {sup.phone} · {sup.category}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-[#4A2E1B] tabular-nums">
                    Payable: {formatMoney(sup.balancePayable, sym)}
                  </span>
                  <button
                    type="button"
                    onClick={() => dbHelpers.deleteSupplier(sup.id)}
                    className="p-1.5 text-[#9B3426] hover:bg-[#FFF5F5] rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <form
            onSubmit={handleAddSupplier}
            className="lg:col-span-4 bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3 h-fit"
          >
            <h4 className="font-display text-base font-semibold text-[#2C1E16]">Add Supplier</h4>
            <input
              type="text"
              required
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              placeholder="Supplier business name"
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
              placeholder="Contact person"
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
            />
            <input
              type="tel"
              required
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              placeholder="Phone number"
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={supCategory}
              onChange={(e) => setSupCategory(e.target.value)}
              placeholder="Category (Coffee, Dairy, Packaging)"
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold cursor-pointer"
            >
              Save Supplier
            </button>
          </form>
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="divide-y divide-[#F2EAE0]">
            {allHistory.length === 0 ? (
              <p className="p-6 text-sm text-[#8B654B] text-center">No stock movements logged yet.</p>
            ) : (
              allHistory.slice(0, 40).map((entry) => (
                <div key={entry.id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <p className="font-semibold text-[#2C1E16]">
                      {entry.itemName}{' '}
                      <span className="text-xs font-normal text-[#8B654B]">
                        · {entry.type.replace('_', ' ')}
                      </span>
                    </p>
                    <p className="text-xs text-[#6B472E]">
                      {entry.note} · {formatDateTime(entry.timestamp)}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      entry.quantityDelta >= 0 ? 'text-[#2E6F4E]' : 'text-[#9B3426]'
                    }`}
                  >
                    {entry.quantityDelta >= 0 ? '+' : ''}
                    {entry.quantityDelta} {entry.unit}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
