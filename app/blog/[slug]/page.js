import { notFound } from 'next/navigation';
import { renderPage } from '@/lib/site';
import { getPost, getPosts } from '@/lib/db';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) return {};
  return { title: `${post.title} | وبلاگ پاپیروس`, description: post.excerpt };
}

export default async function BlogPostPage({ params }) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) notFound();
  const morePosts = getPosts()
    .filter((item) => item.slug !== post.slug)
    .slice(0, 2);
  const { html } = renderPage('blog-post', {
    title: `${post.title} | وبلاگ پاپیروس`,
    description: post.excerpt,
    active: 'blog',
    data: { post, morePosts },
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'وبلاگ', url: '/blog' },
      { label: post.title, url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
