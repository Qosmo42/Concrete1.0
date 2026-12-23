'use client';

import { useState } from 'react';
import Link from 'next/link';

const BlogCategoryDropdown = () => {
  const [isOpen, setIsOpen] = useState(false);

  const categories = [
    { name: 'Download', href: '/download-vh777' },
    { name: 'Register', href: '/vh777-register' },
    { name: 'Login', href: '/vh777-login' },
    { name: 'Deposit', href: '/deposit-money-in-vh777' },
    { name: 'Withdraw', href: '/withdraw-money-from-vh777' },
    { name: 'Review', href: '/blog/vh777-game-review-2026' },
    { name: 'Real or Fake', href: '/blog/is-vh777-real-or-fake' },
    { name: 'Bonus & Referral', href: '/blog/vh777-bonus-referral-guide' },
  ];

  return (
    <div className="relative mb-8">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-full md:w-64 px-4 py-2 bg-secondary text-ink rounded-md border border-line"
      >
        <span>Select Category</span>
        <svg
          className={`w-5 h-5 transition-transform ${isOpen ? 'transform rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute z-10 w-full md:w-64 mt-1 bg-secondary rounded-md shadow-lg border border-line">
          <ul className="py-1">
            {categories.map((category) => (
              <li key={category.name}>
                <Link
                  href={category.href}
                  className="block px-4 py-2 text-ink hover:bg-primary hover:text-accent"
                  onClick={() => setIsOpen(false)}
                >
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default BlogCategoryDropdown;
