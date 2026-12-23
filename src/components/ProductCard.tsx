import { Link } from 'react-router-dom';
import { Eye, ShoppingBag } from 'lucide-react';
import type { Product } from '../data/catalog';
import { formatUsd } from '../utils/commerce';
import { useStore } from '../context/StoreContext';
import { CakeImage } from './CakeImage';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { setQuickViewProduct, addToCart } = useStore();

  const handleQuickAdd = () => {
    const defaultSize = product.sizes[0];
    const defaultFlavour = product.flavours[0];
    addToCart({
      productId: product.id,
      handle: product.handle,
      title: product.title,
      image: product.image,
      size: defaultSize?.label ?? 'Standard',
      flavour: defaultFlavour?.label ?? 'Vanilla',
      decoration: product.decorations[0],
      unitPrice: product.price + (defaultSize?.priceDelta ?? 0) + (defaultFlavour?.priceDelta ?? 0),
      quantity: 1,
    });
  };

  return (
    <article className="group flex flex-col bg-white dark:bg-[#1A110E] rounded-2xl border border-black/[0.07] dark:border-white/[0.08] overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:hover:shadow-black/40">
      <div className="relative aspect-[4/3] bg-[#F8F4EE] dark:bg-[#271A16] overflow-hidden">
        <Link to={`/products/${product.handle}`} className="block w-full h-full">
          <CakeImage
            src={product.image}
            alt={`${product.title} at OneBakeVilla`}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </Link>
        <button
          type="button"
          onClick={() => setQuickViewProduct(product)}
          aria-label={`Quick view ${product.title}`}
          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-[#1A110E]/95 backdrop-blur-xs text-[#1A1715] dark:text-[#F5EFEA] text-xs font-semibold shadow-sm opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-white dark:hover:bg-[#271A16] cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Quick view</span>
        </button>
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6B625B] dark:text-[#BFAEA6] mb-1 truncate">
            <span className={product.availableToday ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#9A6B00] dark:text-amber-400'}>
              {product.availableToday ? '✓ Ready today' : product.availabilityLabel}
            </span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span>{product.subtitle}</span>
          </p>

          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA] leading-snug min-w-0 truncate">
              <Link to={`/products/${product.handle}`} className="hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors">
                {product.title}
              </Link>
            </h3>
            <span className="tabular-nums text-[15px] font-semibold text-[#1A1715] dark:text-[#F5EFEA] shrink-0">
              {formatUsd(product.price)}
            </span>
          </div>

          <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1.5 line-clamp-2 leading-relaxed">
            {product.description}
          </p>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={handleQuickAdd}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Add to Bag</span>
          </button>
          <Link
            to={`/products/${product.handle}`}
            className="py-2 px-3 rounded-lg border border-black/10 dark:border-white/15 hover:border-black/25 dark:hover:border-white/30 text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] whitespace-nowrap transition-colors"
          >
            Options
          </Link>
        </div>
      </div>
    </article>
  );
}
