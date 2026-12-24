import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Quote, Sparkles } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { MEDIA } from '../data/mockData';

export default function AuthLayout({ children, sideTitle, sideSubtitle, sideQuote, sideAuthor }) {
  return (
    <div className="min-h-screen bg-cream grid lg:grid-cols-12">
      {/* Left Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal-400 hover:text-forest transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back home
          </Link>
        </div>

        <div className="my-10 w-full max-w-md mx-auto animate-fade-up">{children}</div>

        <p className="text-xs text-charcoal-400 text-center lg:text-left">
          Demo mode uses local browser storage — no real account data leaves your device.
        </p>
      </div>

      {/* Right Editorial Photography Panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 p-4">
        <div className="relative w-full h-full min-h-[680px] rounded-[2rem] overflow-hidden shadow-elevated">
          <img
            src={MEDIA.authCommunity}
            alt="Smiling HelpHands volunteers in a sunlit greenhouse"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-forest-900/90 via-forest-900/35 to-forest-900/15" />

          <div className="relative z-10 h-full flex flex-col justify-between p-10 xl:p-14 text-white">
            <div className="inline-flex self-start items-center gap-2 rounded-full bg-white/15 backdrop-blur-md border border-white/20 px-4 py-1.5 text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5 text-peach" />
              18,420+ neighbors volunteering this season
            </div>

            <div className="max-w-lg space-y-6">
              <div>
                <h2 className="font-display text-3xl xl:text-4xl font-extrabold leading-tight">
                  {sideTitle}
                </h2>
                <p className="mt-3 text-sm xl:text-base text-sage-100/90 leading-relaxed">
                  {sideSubtitle}
                </p>
              </div>

              <div className="rounded-3xl bg-white/12 border border-white/20 backdrop-blur-md p-6">
                <Quote className="h-6 w-6 text-peach mb-3" />
                <p className="text-sm leading-relaxed text-white/95 italic">"{sideQuote}"</p>
                <p className="mt-3 text-xs font-semibold text-sage-100">{sideAuthor}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
