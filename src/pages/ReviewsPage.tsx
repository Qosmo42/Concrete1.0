import { useState } from 'react';
import { Star } from 'lucide-react';
import { usePageMeta, useStore } from '../context/StoreContext';

export function ReviewsPage() {
  usePageMeta('Customer Reviews (4.8 ★) | OneBakeVilla', 'Read 491+ verified customer reviews for OneBakeVilla at Everleigh Estate Greenbank, Australia, or share your own experience.');

  const { reviews, addReview } = useStore();
  const [author, setAuthor] = useState('');
  const [location, setLocation] = useState('Greenbank, QLD');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : '4.8';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!author.trim() || !comment.trim()) {
      setFeedback({ type: 'err', text: 'Please fill in your name and review.' });
      return;
    }
    setSubmitting(true);
    try {
      await addReview({ author, location, rating, comment });
      setAuthor('');
      setComment('');
      setRating(5);
      setFeedback({ type: 'ok', text: 'Thank you! Your review has been published.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save review.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-black/10 dark:border-white/10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-1.5">
            Verified Customer Voices
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
            Customer Reviews
          </h1>
          <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-2">
            Real feedback from birthday, wedding, and celebration tables around Everleigh Estate Greenbank, Australia.
          </p>
        </div>

        <div className="bg-[#F8F4EE] dark:bg-[#1D1310] rounded-2xl px-6 py-4 flex items-center gap-4 border border-transparent dark:border-white/[0.08]">
          <span className="tabular-nums font-display text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
            {avgRating}
          </span>
          <div>
            <div className="flex items-center gap-0.5 text-[#F6CE3B]">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className="w-4 h-4 fill-current" />
              ))}
            </div>
            <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">
              Based on {485 + reviews.length} verified reviews
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
          {reviews.map((rev) => (
            <article
              key={rev.id}
              className="p-6 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08] flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-0.5 text-[#F6CE3B]">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </div>
                  <span className="text-xs text-[#6B625B] dark:text-[#BFAEA6]">{rev.date}</span>
                </div>
                <p className="text-sm text-[#1A1715] dark:text-[#F5EFEA] leading-relaxed">“{rev.comment}”</p>
              </div>
              <p className="text-xs font-semibold text-[#6B625B] dark:text-[#BFAEA6]">
                {rev.author} <span aria-hidden="true">·</span> {rev.location}
              </p>
            </article>
          ))}
        </div>

        <aside className="lg:col-span-4 bg-white dark:bg-[#1A110E] rounded-2xl border border-black/10 dark:border-white/10 p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">Share Your Experience</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="rev-name" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1">
                Your Name
              </label>
              <input
                id="rev-name"
                type="text"
                required
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Funke Adewale"
                className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
              />
            </div>

            <div>
              <label htmlFor="rev-loc" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1">
                City / Neighbourhood
              </label>
              <input
                id="rev-loc"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Greenbank, QLD"
                className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
              />
            </div>

            <div>
              <label htmlFor="rev-rating" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1">
                Rating
              </label>
              <select
                id="rev-rating"
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
              >
                <option value={5}>5 Stars — Outstanding</option>
                <option value={4}>4 Stars — Very Good</option>
                <option value={3}>3 Stars — Good</option>
                <option value={2}>2 Stars — Fair</option>
                <option value={1}>1 Star — Needs Improvement</option>
              </select>
            </div>

            <div>
              <label htmlFor="rev-comment" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1">
                Your Review
              </label>
              <textarea
                id="rev-comment"
                rows={4}
                required
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="How was the flavour, frosting, and delivery timing?"
                className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
              />
            </div>

            {feedback && (
              <p className={`text-xs ${feedback.type === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#47180e] dark:text-[#E8A889]'}`}>
                {feedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
