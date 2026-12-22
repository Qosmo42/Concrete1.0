import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { Post } from '../types';
import { formatDisplayDate } from '../utils/sanitize';
import { PostThumbnail } from './PostThumbnail';

interface PostCardProps {
  post: Post;
  featured?: boolean;
}

export const PostCard: React.FC<PostCardProps> = ({ post, featured = false }) => {
  return (
    <article
      className={`group flex flex-col bg-white border border-[#E4E5E9] rounded-lg overflow-hidden transition-colors hover:border-[#C5CAD3] ${
        featured ? 'h-full' : ''
      }`}
    >
      <Link to={`/post/${post.slug}`} className="block overflow-hidden" tabIndex={-1}>
        <PostThumbnail
          src={post.featuredImage}
          alt={post.title}
          categorySlug={post.categorySlug}
          title={post.title}
          className={featured ? 'aspect-[16/9]' : 'aspect-[4/3]'}
          priority={featured}
        />
      </Link>

      <div className="flex flex-col flex-1 p-5 sm:p-6">
        <div className="flex items-center gap-2 text-xs text-[#555B66]">
          <Link
            to={`/category/${post.categorySlug}`}
            className="font-medium text-[#1D4ED8] hover:text-[#1E40AF] transition-colors"
          >
            {post.categoryName}
          </Link>
          <span aria-hidden="true">·</span>
          <time dateTime={post.publishedAt} className="tabular-nums">
            {formatDisplayDate(post.publishedAt)}
          </time>
        </div>

        <h3
          className={`mt-2.5 font-display font-bold tracking-tight text-[#111318] leading-snug ${
            featured ? 'text-2xl sm:text-[1.65rem]' : 'text-[1.15rem]'
          }`}
        >
          <Link
            to={`/post/${post.slug}`}
            className="hover:text-[#1D4ED8] transition-colors"
          >
            {post.title}
          </Link>
        </h3>

        <p className="mt-2.5 text-sm text-[#555B66] leading-relaxed line-clamp-3 flex-1">
          {post.excerpt}
        </p>

        <div className="mt-5 pt-4 border-t border-[#ECEEF2] flex items-center justify-between gap-3">
          <span className="text-xs text-[#6B7280] tabular-nums">
            {post.readTimeMinutes} min read
          </span>
          <Link
            to={`/post/${post.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111318] group-hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
          >
            Read More
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </article>
  );
};
