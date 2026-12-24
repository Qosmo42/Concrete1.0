import React from 'react';
import { Compass } from 'lucide-react';
import EmptyState from '../components/ui/EmptyState';

export default function NotFound() {
  return (
    <div className="max-w-3xl mx-auto px-4 pt-36 pb-24">
      <EmptyState
        icon={Compass}
        title="We couldn't find that page"
        description="The link may be outdated. Let's get you back to meaningful ways to help."
        actionLabel="Back to home"
        actionTo="/"
      />
    </div>
  );
}
