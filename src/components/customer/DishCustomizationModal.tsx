import React, { useMemo, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { MenuItem, OrderItem } from '../../types/models';
import { SafeImage } from '../common/SafeImage';
import { VegIndicator } from '../common/VegIndicator';
import { formatMoney } from '../../lib/formatters';

interface DishCustomizationModalProps {
  dish: MenuItem | null;
  currencySymbol: string;
  onClose: () => void;
  onAddToCart: (orderItem: OrderItem) => void;
}

export const DishCustomizationModal: React.FC<DishCustomizationModalProps> = ({
  dish,
  currencySymbol,
  onClose,
  onAddToCart,
}) => {
  const [portion, setPortion] = useState<'half' | 'full'>('full');
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>([]);
  const [instructions, setInstructions] = useState('');
  const [quantity, setQuantity] = useState(1);

  const effectiveOptions = useMemo(() => {
    if (!dish) return {};
    const map: Record<string, string> = {};
    for (const group of dish.customisations || []) {
      if (selectedOptions[group.id]) {
        map[group.id] = selectedOptions[group.id];
      } else if (group.required && group.options.length > 0) {
        map[group.id] = group.options[0].id;
      }
    }
    return map;
  }, [dish, selectedOptions]);

  if (!dish) return null;

  const activeBasePrice = dish.hasPortions
    ? portion === 'half'
      ? dish.halfPrice ?? Math.round(dish.price * 0.6)
      : dish.fullPrice ?? dish.price
    : dish.price;

  const activeUnitCost = dish.hasPortions
    ? portion === 'half'
      ? dish.halfCostPrice ?? (dish.costPrice ? Math.round(dish.costPrice * 0.55) : undefined)
      : dish.fullCostPrice ?? dish.costPrice
    : dish.costPrice;

  const activeUnitProfit = dish.hasPortions
    ? portion === 'half'
      ? dish.halfProfit ?? (dish.profitPerUnit !== undefined ? Math.round(dish.profitPerUnit * 0.55) : undefined)
      : dish.fullProfit ?? dish.profitPerUnit
    : dish.profitPerUnit;

  const customisationDelta = (dish.customisations || []).reduce((sum, group) => {
    const optId = effectiveOptions[group.id];
    const opt = group.options.find((o) => o.id === optId);
    return sum + (opt?.priceDelta || 0);
  }, 0);

  const addOnsDelta = (dish.addOns || [])
    .filter((a) => selectedAddOnIds.includes(a.id))
    .reduce((sum, a) => sum + a.price, 0);

  const unitTotal = activeBasePrice + customisationDelta + addOnsDelta;
  const lineTotal = unitTotal * quantity;

  const toggleAddOn = (id: string) => {
    setSelectedAddOnIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    const chosenCustomisations = (dish.customisations || [])
      .map((g) => {
        const opt = g.options.find((o) => o.id === effectiveOptions[g.id]);
        return opt
          ? { groupName: g.name, optionLabel: opt.label, priceDelta: opt.priceDelta }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const chosenAddOns = (dish.addOns || [])
      .filter((a) => selectedAddOnIds.includes(a.id))
      .map((a) => ({ name: a.name, price: a.price }));

    onAddToCart({
      menuItemId: dish.id,
      name: dish.name,
      basePrice: activeBasePrice,
      unitCost: activeUnitCost,
      unitProfit: activeUnitProfit,
      portion: dish.hasPortions ? portion : undefined,
      quantity,
      isVeg: dish.isVeg,
      imageUrl: dish.imageUrl,
      selectedCustomisations: chosenCustomisations,
      selectedAddOns: chosenAddOns,
      specialInstructions: instructions.trim() || undefined,
      lineTotal,
    });
    setPortion('full');
    setSelectedOptions({});
    setSelectedAddOnIds([]);
    setInstructions('');
    setQuantity(1);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F140E]/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] flex flex-col bg-[#FAF6F0] rounded-t-2xl sm:rounded-2xl border border-[#E8DFD3] shadow-2xl overflow-hidden">
        {/* Dish Header */}
        <div className="flex items-start gap-3.5 p-4 bg-white border-b border-[#E8DFD3]">
          <SafeImage
            src={dish.imageUrl}
            alt={dish.name}
            className="w-20 h-20 rounded-xl object-cover shrink-0 border border-[#E8DFD3]"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <VegIndicator isVeg={dish.isVeg} />
              {dish.isBestseller && (
                <span className="text-xs font-semibold text-[#7A5238]">Bestseller</span>
              )}
            </div>
            <h3 className="font-display text-lg font-semibold text-[#2C1E16] leading-snug">
              {dish.name}
            </h3>
            <p className="text-xs text-[#6B472E] mt-0.5 line-clamp-2">{dish.description}</p>
            <p className="font-mono text-sm font-semibold text-[#2C1E16] mt-1.5 tabular-nums">
              {formatMoney(activeBasePrice, currencySymbol)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization"
            className="p-1.5 rounded-lg text-[#6B472E] hover:bg-[#F2EAE0]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Options Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Half / Full Portion Selector */}
          {dish.hasPortions && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-semibold text-[#2C1E16]">Portion Size</h4>
                <span className="text-xs text-[#8B654B]">Choose Half or Full</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPortion('half')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    portion === 'half'
                      ? 'bg-[#4A2E1B] text-[#FAF6F0] border-[#4A2E1B]'
                      : 'bg-white text-[#2C1E16] border-[#E8DFD3] hover:bg-[#FDFBF7]'
                  }`}
                >
                  <p className="text-xs font-semibold">Half Portion</p>
                  <p className="font-mono text-sm font-semibold mt-0.5 tabular-nums">
                    {formatMoney(dish.halfPrice ?? Math.round(dish.price * 0.6), currencySymbol)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setPortion('full')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    portion === 'full'
                      ? 'bg-[#4A2E1B] text-[#FAF6F0] border-[#4A2E1B]'
                      : 'bg-white text-[#2C1E16] border-[#E8DFD3] hover:bg-[#FDFBF7]'
                  }`}
                >
                  <p className="text-xs font-semibold">Full Portion</p>
                  <p className="font-mono text-sm font-semibold mt-0.5 tabular-nums">
                    {formatMoney(dish.fullPrice ?? dish.price, currencySymbol)}
                  </p>
                </button>
              </div>
            </div>
          )}

          {(dish.customisations || []).map((group) => (
            <div key={group.id}>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-semibold text-[#2C1E16]">{group.name}</h4>
                <span className="text-xs text-[#8B654B]">
                  {group.required ? 'Required · Choose 1' : 'Optional'}
                </span>
              </div>
              <div className="bg-white border border-[#E8DFD3] rounded-xl divide-y divide-[#F2EAE0]">
                {group.options.map((opt) => {
                  const checked = effectiveOptions[group.id] === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-3 cursor-pointer hover:bg-[#FDFBF7]"
                    >
                      <span className="flex items-center gap-3 text-sm text-[#2C1E16]">
                        <input
                          type="radio"
                          name={group.id}
                          checked={checked}
                          onChange={() =>
                            setSelectedOptions((prev) => ({ ...prev, [group.id]: opt.id }))
                          }
                          className="accent-[#4A2E1B] w-4 h-4"
                        />
                        {opt.label}
                      </span>
                      <span className="font-mono text-xs text-[#6B472E] tabular-nums">
                        {opt.priceDelta > 0
                          ? `+${formatMoney(opt.priceDelta, currencySymbol)}`
                          : 'Included'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          {(dish.addOns || []).length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-semibold text-[#2C1E16]">Add-ons</h4>
                <span className="text-xs text-[#8B654B]">Optional</span>
              </div>
              <div className="bg-white border border-[#E8DFD3] rounded-xl divide-y divide-[#F2EAE0]">
                {dish.addOns.map((addon) => {
                  const checked = selectedAddOnIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-3 cursor-pointer hover:bg-[#FDFBF7]"
                    >
                      <span className="flex items-center gap-3 text-sm text-[#2C1E16]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddOn(addon.id)}
                          className="accent-[#2E6F4E] w-4 h-4 rounded"
                        />
                        {addon.name}
                      </span>
                      <span className="font-mono text-xs text-[#6B472E] tabular-nums">
                        {addon.price > 0
                          ? `+${formatMoney(addon.price, currencySymbol)}`
                          : 'Free'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="dish-special-instructions"
              className="block text-sm font-semibold text-[#2C1E16] mb-1.5"
            >
              Special instructions
            </label>
            <textarea
              id="dish-special-instructions"
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g., Extra hot, less ice, allergies..."
              className="w-full rounded-xl bg-white border border-[#E8DFD3] px-3.5 py-2.5 text-sm text-[#2C1E16] placeholder:text-[#A08672] focus:outline-none focus:border-[#4A2E1B]"
            />
          </div>
        </div>

        {/* Sticky Action Bar */}
        <div className="p-4 bg-white border-t border-[#E8DFD3] flex items-center gap-3">
          <div className="inline-flex items-center border border-[#E8DFD3] rounded-xl bg-[#FAF6F0]">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="p-2.5 text-[#4A2E1B] hover:bg-[#F2EAE0] rounded-l-xl"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-9 text-center font-mono text-sm font-semibold tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => q + 1)}
              aria-label="Increase quantity"
              className="p-2.5 text-[#4A2E1B] hover:bg-[#F2EAE0] rounded-r-xl"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 py-3 px-4 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] transition-colors flex items-center justify-between cursor-pointer"
          >
            <span>Add to order</span>
            <span className="font-mono tabular-nums">
              {formatMoney(lineTotal, currencySymbol)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
