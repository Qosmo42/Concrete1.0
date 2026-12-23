import { Link } from 'react-router-dom';
import {
  MapPin, ThumbsUp, CheckCircle, Clock, Camera, Zap,
  AlertTriangle, OctagonAlert, Construction, Layers, Activity,
  Droplets, Waves, TrafficCone, Lightbulb, ShieldAlert, Siren
} from 'lucide-react';
import { motion } from 'framer-motion';
import { SeverityBadge, StatusBadge } from '@/components/shared/HealthBadge';
import { formatDistanceToNow } from 'date-fns';

const categoryFaviconMap = {
  pothole: { icon: AlertTriangle, bg: 'bg-amber-100/80 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300' },
  'broken divider': { icon: OctagonAlert, bg: 'bg-red-100/80 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300' },
  'unsafe surface': { icon: Construction, bg: 'bg-orange-100/80 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300' },
  'road damage': { icon: Layers, bg: 'bg-rose-100/80 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300' },
  crack: { icon: Activity, bg: 'bg-yellow-100/80 text-yellow-800 border-yellow-200 dark:bg-yellow-950/50 dark:text-yellow-300' },
  waterlogging: { icon: Droplets, bg: 'bg-blue-100/80 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300' },
  flooding: { icon: Waves, bg: 'bg-cyan-100/80 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300' },
  'broken road': { icon: Construction, bg: 'bg-red-100/80 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300' },
  'missing signage': { icon: TrafficCone, bg: 'bg-purple-100/80 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300' },
  'unsafe construction': { icon: ShieldAlert, bg: 'bg-amber-100/80 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300' },
  'drainage issue': { icon: Waves, bg: 'bg-teal-100/80 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300' },
  streetlight: { icon: Lightbulb, bg: 'bg-indigo-100/80 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300' },
  'safety hazard': { icon: Siren, bg: 'bg-red-100/80 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300' },
};

function getComplaintFavicon(complaint) {
  const categoryStr = (complaint.category || '').toLowerCase();
  const issueTypeStr = (complaint.detected_issue_type || '').toLowerCase();
  const titleStr = (complaint.title || '').toLowerCase();

  for (const [key, config] of Object.entries(categoryFaviconMap)) {
    if (categoryStr.includes(key) || issueTypeStr.includes(key) || titleStr.includes(key)) {
      return config;
    }
  }

  return { icon: MapPin, bg: 'bg-blue-100/80 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300' };
}

export default function ComplaintCard({ complaint, index = 0 }) {
  const timeAgo = complaint.created_date
    ? formatDistanceToNow(new Date(complaint.created_date), { addSuffix: true })
    : 'Recently';
  const aiScore = complaint.ai_confidence > 1 ? complaint.ai_confidence : Math.round((complaint.ai_confidence || 0) * 100);
  
  const faviconConfig = getComplaintFavicon(complaint);
  const FaviconIcon = faviconConfig.icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3 }}
    >
      <Link to={`/complaints/${complaint.id}`}>
        <div className="bg-card rounded-2xl border border-border/60 p-5 sm:p-6 transition-all duration-200 hover:shadow-md hover:border-primary/30">
          {/* Header */}
          <div className="flex items-start gap-4 mb-4">
            <div className={`w-11 h-11 rounded-2xl ${faviconConfig.bg} border flex items-center justify-center shrink-0 shadow-sm mt-0.5`}>
              <FaviconIcon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-3 mb-1">
                <h3 className="font-semibold text-foreground text-base leading-snug line-clamp-2 flex-1">
                  {complaint.title}
                </h3>
                <SeverityBadge severity={complaint.severity} />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-muted-foreground/70" />
                <span className="truncate font-medium">{complaint.location_text || complaint.district || 'Location not set'}</span>
              </div>
            </div>
          </div>

          {/* Description */}
          {complaint.description && (
            <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2 mb-4 leading-relaxed pl-[3.25rem]">
              {complaint.description}
            </p>
          )}

          {/* AI Badge & Authority Chain Wrapper */}
          <div className="space-y-2 mb-4 pl-[3.25rem]">
            {complaint.ai_confidence && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 dark:bg-purple-950/40 rounded-xl border border-purple-100 dark:border-purple-800">
                <Zap className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span className="text-xs text-purple-700 dark:text-purple-300 font-semibold">
                  {complaint.ai_verification_status || 'AI Verified'} · {complaint.detected_issue_type || complaint.category} · {aiScore}%
                </span>
              </div>
            )}

            {/* Authority Routing Chain */}
            <div className="flex items-center gap-2 py-2 px-3 bg-secondary/40 dark:bg-secondary/20 rounded-xl text-xs text-muted-foreground border border-border/40 overflow-hidden w-full flex-wrap">
              <span className="font-extrabold text-[10px] uppercase tracking-wider text-primary mr-0.5">Agency Route:</span>
              <span className="font-semibold text-foreground truncate max-w-[140px]">
                {complaint.location_text?.split(',')[0] || 'Hyderabad Road'}
              </span>
              <span className="text-muted-foreground/60">→</span>
              <span className="font-semibold text-foreground truncate max-w-[140px]">
                {complaint.ward?.split(' Ward')[0] || 'Khairatabad'} Ward
              </span>
              <span className="text-muted-foreground/60">→</span>
              <span className="font-semibold text-foreground truncate max-w-[180px]">
                {complaint.authority?.split(' Department')[0] || 'GHMC Road Dept'}
              </span>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pt-3 border-t border-border/50 text-xs">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                <ThumbsUp className="w-4 h-4 text-primary/80" />
                <span>{complaint.upvote_count || complaint.upvotes || 0}</span>
              </div>
              <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                <CheckCircle className="w-4 h-4 text-green-600" />
                <span>{complaint.verification_count || complaint.verified_count || 0} verified</span>
              </div>
              <span className="hidden sm:inline text-muted-foreground font-medium">
                {complaint.community_confidence_score || 0}% confidence
              </span>
              {complaint.media_urls?.length > 0 && (
                <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                  <Camera className="w-4 h-4" />
                  <span>{complaint.media_urls.length}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={complaint.status} />
              <div className="flex items-center gap-1 text-muted-foreground">
                <Clock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{timeAgo}</span>
              </div>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
