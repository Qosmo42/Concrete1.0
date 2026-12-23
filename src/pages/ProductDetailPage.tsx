import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Clock, Minus, Plus, ShieldCheck, ShoppingBag, Star, Truck } from 'lucide-react';
import { getProductByHandle, PRODUCTS } from '../data/catalog';
import { formatUsd } from '../utils/commerce';
import { usePageMeta, useStore } from '../context/StoreContext';
import { CakeImage } from '../components/CakeImage';
import { ProductCard } from '../components/ProductCard';

export function ProductDetailPage() {
  const { handle } = useParams<{ handle: string }>();
  const product = getProductByHandle(handle ?? '') ?? PRODUCTS[0];
  const { addToCart, reviews } = useStore();

  const [activeImage, setActiveImage] = useState(product.image);
  const [sizeIdx, setSizeIdx] = useState(0);
  const [flavourIdx, setFlavourIdx] = useState(0);
  const [decoration, setDecoration] = useState(product.decorations[0] ?? '');
  const [inscription, setInscription] = useState('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setActiveImage(product.image);
    setSizeIdx(0);
    setFlavourIdx(0);
    setDecoration(product.decorations[0] ?? '');
    setInscription('');
    setQuantity(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [product]);

  usePageMeta(`${product.title} – ${formatUsd(product.price)} | OneBakeVilla`, product.description);

  const selectedSize = product.sizes[sizeIdx] ?? product.sizes[0];
  const selectedFlavour = product.flavours[flavourIdx] ?? product.flavours[0];
  const unitPrice = product.price + (selectedSize?.priceDelta ?? 0) + (selectedFlavour?.priceDelta ?? 0);

  const related = PRODUCTS.filter(
    (p) => p.id !== product.id && p.categories.some((c) => product.categories.includes(c))
  ).slice(0, 4);

  const productReviews = reviews.filter(
    (r) => !r.productHandle || r.productHandle === product.handle
  ).slice(0, 3);

  const handleAdd = () => {
    addToCart({
      productId: product.id,
      handle: product.handle,
      title: product.title,
      image: product.image,
      size: selectedSize?.label ?? 'Standard',
      flavour: selectedFlavour?.label ?? 'Vanilla',
      decoration,
      inscription: inscription.trim() || undefined,
      unitPrice,
      quantity,
    });
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-16">
      <nav aria-label="Breadcrumb" className="text-xs text-[#6B625B] dark:text-[#BFAEA6] flex items-center gap-2">
        <Link to="/" className="hover:text-[#1A1715] dark:hover:text-[#F5EFEA]">Home</Link>
        <span>/</span>
        <Link to="/collections/all" className="hover:text-[#1A1715] dark:hover:text-[#F5EFEA]">All Cakes</Link>
        <span>/</span>
        <span className="text-[#1A1715] dark:text-[#F5EFEA] font-medium">{product.title}</span>
      </nav>

      {/* Product Schema JSON-LD */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: product.title,
            description: product.description,
            offers: {
              '@type': 'Offer',
              priceCurrency: 'USD',
              price: unitPrice,
              availability: 'https://schema.org/InStock',
            },
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: product.rating,
              reviewCount: product.reviewCount,
            },
          }),
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Gallery */}
        <div className="lg:col-span-6 space-y-4 lg:sticky lg:top-28">
          <div className="aspect-[4/3] rounded-3xl overflow-hidden bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08]">
            <CakeImage
              src={activeImage}
              alt={product.title}
              priority
              className="w-full h-full object-cover"
            />
          </div>
          {product.gallery.length > 1 && (
            <div className="grid grid-cols-4 gap-3">
              {product.gallery.map((img, i) => (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  onClick={() => setActiveImage(img)}
                  aria-label={`View image ${i + 1} of ${product.title}`}
                  className={`aspect-[4/3] rounded-xl overflow-hidden bg-[#F8F4EE] dark:bg-[#1D1310] border-2 transition-colors cursor-pointer ${
                    activeImage === img
                      ? 'border-[#47180e] dark:border-[#E8A889]'
                      : 'border-transparent hover:border-black/20 dark:hover:border-white/25'
                  }`}
                >
                  <CakeImage src={img} alt={`${product.title} view ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Purchase Module */}
        <div className="lg:col-span-6 space-y-6">
          <div>
            <p className="text-xs font-medium text-[#6B625B] dark:text-[#BFAEA6]">
              <span className={product.availableToday ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-[#9A6B00] dark:text-amber-400 font-semibold'}>
                {product.availableToday ? '✓ Ready today' : product.availabilityLabel}
              </span>
              <span aria-hidden="true" className="mx-2">·</span>
              <span>{product.subtitle}</span>
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mt-1.5">
              {product.title}
            </h1>
            <div className="mt-3 flex items-center gap-4">
              <span className="tabular-nums text-2xl font-bold text-[#47180e] dark:text-[#E8A889]">
                {formatUsd(unitPrice)}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-[#6B625B] dark:text-[#BFAEA6]">
                <Star className="w-3.5 h-3.5 fill-[#F6CE3B] text-[#F6CE3B]" />
                <strong className="text-[#1A1715] dark:text-[#F5EFEA] tabular-nums">{product.rating}</strong> ({product.reviewCount} reviews)
              </span>
            </div>
            <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-4 leading-relaxed">
              {product.description}
            </p>
          </div>

          <div className="space-y-4 pt-4 border-t border-black/10 dark:border-white/10">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                1. Choose Size
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {product.sizes.map((s, idx) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setSizeIdx(idx)}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      sizeIdx === idx
                        ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20 text-[#1A1715] dark:text-[#F5EFEA]'
                        : 'border-black/15 dark:border-white/15 text-[#6B625B] dark:text-[#BFAEA6] hover:border-black/30 dark:hover:border-white/30'
                    }`}
                  >
                    <span className="text-left">{s.label}</span>
                    <span className="tabular-nums font-semibold shrink-0 ml-2">
                      {formatUsd(product.price + s.priceDelta + (selectedFlavour?.priceDelta ?? 0))}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pdp-flavour" className="block text-xs font-semibold uppercase tracking-wider text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                  2. Sponge Flavour
                </label>
                <select
                  id="pdp-flavour"
                  value={flavourIdx}
                  onChange={(e) => setFlavourIdx(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                >
                  {product.flavours.map((f, idx) => (
                    <option key={f.label} value={idx}>
                      {f.label} {f.priceDelta > 0 ? `(+${formatUsd(f.priceDelta)})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pdp-deco" className="block text-xs font-semibold uppercase tracking-wider text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                  3. Decoration Finish
                </label>
                <select
                  id="pdp-deco"
                  value={decoration}
                  onChange={(e) => setDecoration(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                >
                  {product.decorations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pdp-msg" className="block text-xs font-semibold uppercase tracking-wider text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                4. Cake Message / Inscription (Optional)
              </label>
              <input
                id="pdp-msg"
                type="text"
                maxLength={65}
                value={inscription}
                onChange={(e) => setInscription(e.target.value)}
                placeholder="e.g. Happy Birthday Chinedu!"
                className="w-full px-4 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
              />
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <div className="inline-flex items-center justify-between border border-black/15 dark:border-white/15 rounded-xl px-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="p-3 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] rounded-lg cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="tabular-nums px-4 text-sm font-bold">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  aria-label="Increase quantity"
                  className="p-3 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] rounded-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAdd}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Add to Bag · {formatUsd(unitPrice * quantity)}</span>
              </button>
            </div>
          </div>

          <div className="bg-[#F8F4EE] dark:bg-[#1D1310] rounded-2xl p-5 space-y-2.5 text-xs text-[#6B625B] dark:text-[#BFAEA6] border border-transparent dark:border-white/[0.06]">
            <p className="flex items-center gap-2 text-[#1A1715] dark:text-[#F5EFEA]">
              <Clock className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
              <span><strong>Preparation:</strong> {product.prepTime}</span>
            </p>
            <p className="flex items-center gap-2 text-[#1A1715] dark:text-[#F5EFEA]">
              <Truck className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
              <span><strong>Delivery:</strong> Chilled delivery from $8 (Free pickup at Everleigh Estate Greenbank, Australia)</span>
            </p>
            <p className="flex items-center gap-2 text-[#1A1715] dark:text-[#F5EFEA]">
              <ShieldCheck className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
              <span><strong>Ingredients:</strong> {product.ingredientsNote}</span>
            </p>
            <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
              <Check className="w-4 h-4 shrink-0" />
              <span>Backed by OneBakeVilla freshness guarantee</span>
            </p>
          </div>
        </div>
      </div>

      {/* Product Reviews */}
      <section className="pt-10 border-t border-black/10 dark:border-white/10">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">Customer Reviews</h2>
          <Link to="/pages/reviews" className="text-xs font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline">
            Write a review →
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {productReviews.map((rev) => (
            <div key={rev.id} className="p-5 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] border border-transparent dark:border-white/[0.06] space-y-2.5">
              <div className="flex items-center gap-0.5 text-[#F6CE3B]">
                {Array.from({ length: rev.rating }).map((_, idx) => (
                  <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                ))}
              </div>
              <p className="text-sm text-[#1A1715] dark:text-[#F5EFEA]">“{rev.comment}”</p>
              <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6]">
                {rev.author} · {rev.location} · {rev.date}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Related Cakes */}
      {related.length > 0 && (
        <section className="pt-10 border-t border-black/10 dark:border-white/10">
          <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-6">
            You May Also Love
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
