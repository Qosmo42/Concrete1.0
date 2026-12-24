import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MapPin, Heart, Users, Check, ArrowUpRight } from 'lucide-react';
import Badge from './ui/Badge';
import Button from './ui/Button';
import { useApp } from '../context/AppContext';
import Avatar from './Avatar';
import { formatShortDate, getSlotUrgency } from '../utils/helpers';

export default function OpportunityCard({ opportunity, layout = 'vertical' }) {
  const { toggleSaveOpportunity, applyToOpportunity } = useApp();
  const slotInfo = getSlotUrgency(
    opportunity.liveAvailableSlots ?? opportunity.availableSlots,
    opportunity.totalSlots
  );

  const fillPercent = Math.round(
    ((opportunity.totalSlots - (opportunity.liveAvailableSlots ?? opportunity.availableSlots)) /
      Math.max(opportunity.totalSlots, 1)) *
      100
  );

  if (layout === 'horizontal') {
    return (
      <article className="group flex flex-col sm:flex-row rounded-3xl bg-white border border-cream-300/90 overflow-hidden shadow-card hover:shadow-elevated transition-all duration-300 hover:-translate-y-0.5">
        <Link
          to={`/opportunities/${opportunity.id}`}
          className="relative sm:w-64 h-52 sm:h-auto shrink-0 overflow-hidden bg-cream-200"
        >
          <img
            src={opportunity.image}
            alt={opportunity.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute top-3 left-3">
            <Badge tone="white">{opportunity.category}</Badge>
          </div>
        </Link>
        <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-3">
              <Link to={`/opportunities/${opportunity.id}`}>
                <h3 className="font-display text-lg font-bold text-charcoal group-hover:text-forest transition-colors leading-snug">
                  {opportunity.title}
                </h3>
              </Link>
              <button
                type="button"
                onClick={() => toggleSaveOpportunity(opportunity.id)}
                aria-label={opportunity.isSaved ? 'Remove from saved' : 'Save opportunity'}
                className={`h-9 w-9 shrink-0 rounded-full border flex items-center justify-center transition-all ${
                  opportunity.isSaved
                    ? 'bg-peach-100 border-peach-300 text-peach-600'
                    : 'bg-cream border-cream-300 text-charcoal-400 hover:text-peach-600 hover:border-peach-200'
                }`}
              >
                <Heart className="h-4 w-4" fill={opportunity.isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>
            <p className="text-sm text-charcoal-400 mt-1.5 line-clamp-2 leading-relaxed">
              {opportunity.shortDescription}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-xs text-charcoal-500">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-forest" />
                {formatShortDate(opportunity.date)} · {opportunity.time.split('–')[0].trim()}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-forest" />
                {opportunity.location}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-cream-200">
            <Badge tone={slotInfo.tone} dot>{slotInfo.label}</Badge>
            <div className="flex items-center gap-2">
              <Button to={`/opportunities/${opportunity.id}`} variant="ghost" size="sm">
                Details
              </Button>
              {opportunity.isApplied ? (
                <Button variant="sage" size="sm" disabled>
                  <Check className="h-3.5 w-3.5" /> Applied
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => applyToOpportunity(opportunity.id)}
                >
                  Apply Now
                </Button>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col rounded-3xl bg-white border border-cream-300/80 overflow-hidden shadow-card hover:shadow-elevated transition-all duration-300 hover:-translate-y-1">
      <div className="relative h-56 overflow-hidden bg-cream-200">
        <Link to={`/opportunities/${opportunity.id}`} className="block h-full w-full">
          <img
            src={opportunity.image}
            alt={opportunity.title}
            className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-charcoal-900/40 via-transparent to-transparent" />
        </Link>
        <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between">
          <Badge tone="white" size="xs">{opportunity.category}</Badge>
          <button
            type="button"
            onClick={() => toggleSaveOpportunity(opportunity.id)}
            aria-label={opportunity.isSaved ? 'Remove from saved' : 'Save opportunity'}
            className={`h-9 w-9 rounded-full flex items-center justify-center backdrop-blur-md transition-all duration-200 shadow-sm ${
              opportunity.isSaved
                ? 'bg-peach text-white scale-105'
                : 'bg-white/90 text-charcoal-500 hover:bg-white hover:text-peach-600'
            }`}
          >
            <Heart className="h-4 w-4" fill={opportunity.isSaved ? 'currentColor' : 'none'} />
          </button>
        </div>
        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between text-white text-xs font-medium">
          <span className="inline-flex items-center gap-1.5 bg-charcoal-900/55 backdrop-blur-sm px-2.5 py-1 rounded-full">
            <Calendar className="h-3 w-3 text-peach" />
            {formatShortDate(opportunity.date)}
          </span>
          <span className="inline-flex items-center gap-1 bg-charcoal-900/55 backdrop-blur-sm px-2.5 py-1 rounded-full">
            <MapPin className="h-3 w-3 text-sage-200" />
            {opportunity.location}
          </span>
        </div>
      </div>

      <div className="flex-1 flex flex-col p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-2.5">
          <Avatar
            src={opportunity.organizer.avatar}
            name={opportunity.organizer.coordinator || opportunity.organizer.name}
            size="xs"
            className="ring-1 ring-cream-300"
          />
          <span className="text-xs font-medium text-charcoal-400 truncate">
            {opportunity.organizer.name}
          </span>
        </div>

        <Link to={`/opportunities/${opportunity.id}`}>
          <h3 className="font-display text-lg font-bold text-charcoal leading-snug group-hover:text-forest transition-colors line-clamp-2">
            {opportunity.title}
          </h3>
        </Link>

        <p className="text-sm text-charcoal-400 mt-2 leading-relaxed line-clamp-2">
          {opportunity.shortDescription}
        </p>

        <div className="mt-5 pt-4 border-t border-cream-200">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="inline-flex items-center gap-1 text-charcoal-500 font-medium">
              <Users className="h-3.5 w-3.5 text-forest" />
              {slotInfo.label}
            </span>
            <span className="text-charcoal-400">{fillPercent}% filled</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-cream-200 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                slotInfo.tone === 'peach' ? 'bg-peach-500' : 'bg-forest'
              }`}
              style={{ width: `${Math.min(100, fillPercent)}%` }}
            />
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2.5">
          <Button
            to={`/opportunities/${opportunity.id}`}
            variant="secondary"
            size="sm"
            className="flex-1"
          >
            View Details
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
          {opportunity.isApplied ? (
            <Button variant="sage" size="sm" className="flex-1" disabled>
              <Check className="h-3.5 w-3.5" />
              Applied
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              onClick={() => applyToOpportunity(opportunity.id)}
            >
              Apply Now
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
