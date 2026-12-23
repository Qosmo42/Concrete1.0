import { motion } from 'framer-motion';
import { Calendar, MapPin, ArrowRight } from 'lucide-react';
import { IMAGES, ikUrl } from '../../../config/images';
import { SITE_CONFIG } from '../../../config/site';
import { Badge } from '../../common/Badge';
import { Button } from '../../common/Button';
import { Container } from '../../common/Container';
import { ImageWithFallback } from '../../common/ImageWithFallback';
import { Countdown } from './Countdown';

export function Hero() {
  return (
    <section
      id="hero"
      className="relative flex min-h-[calc(100vh-5rem)] items-center overflow-hidden py-16 sm:py-24"
    >
      {/* Background Image Placeholder with Gradient Overlay */}
      <div className="pointer-events-none absolute inset-0 -z-20">
        <ImageWithFallback
          src={ikUrl(IMAGES.heroBg, { w: 1600, q: 80 })}
          alt="Inspiria Symposium Main Auditorium"
          width={1600}
          height={900}
          containerClassName="h-full w-full"
          className="opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-bg/75 via-bg/85 to-bg" />
      </div>

      {/* Vibrant animated ambient orbs */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.12, 1], opacity: [0.22, 0.34, 0.22] }}
        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -left-24 top-16 -z-10 h-80 w-80 rounded-full bg-accent/25 blur-3xl"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.15, 1], opacity: [0.18, 0.3, 0.18] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        className="pointer-events-none absolute -right-24 bottom-12 -z-10 h-96 w-96 rounded-full bg-secondary/20 blur-3xl"
      />

      <Container>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="mx-auto flex max-w-4xl flex-col items-center text-center"
        >
          <Badge tone="secondary" className="mb-5">
            Annual Techno-Management Symposium • {SITE_CONFIG.organizer}
          </Badge>

          <h1 className="bg-gradient-to-r from-text via-text to-accent bg-clip-text font-heading text-4xl font-extrabold tracking-tight text-transparent sm:text-6xl lg:text-7xl">
            {SITE_CONFIG.eventName}
          </h1>

          <p className="mt-4 max-w-2xl text-lg text-text-muted sm:text-xl">
            {SITE_CONFIG.tagline}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-sm text-text-muted sm:gap-6">
            <span className="inline-flex items-center gap-2">
              <Calendar className="h-4 w-4 text-accent" aria-hidden="true" />
              {SITE_CONFIG.dates.display}
            </span>
            <span className="inline-flex items-center gap-2">
              <MapPin className="h-4 w-4 text-secondary" aria-hidden="true" />
              {SITE_CONFIG.venue.name}
            </span>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Button as="a" href="#register" size="lg">
              Register Now
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button as="a" href="#schedule" variant="secondary" size="lg">
              View Schedule
            </Button>
          </div>

          <div className="mt-12 w-full max-w-lg">
            <Countdown targetDate={SITE_CONFIG.dates.isoTarget} />
          </div>
        </motion.div>
      </Container>
    </section>
  );
}
