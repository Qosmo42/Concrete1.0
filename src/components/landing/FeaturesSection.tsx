import {
  Clock,
  MapPin,
  Salad,
  ShieldCheck,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { FEATURES, type FeatureItem } from '@/data/landing';
import { Badge, Card, Container, SectionHeading } from '@/components/ui';

const iconMap: Record<FeatureItem['icon'], LucideIcon> = {
  sparkles: Sparkles,
  wallet: Wallet,
  clock: Clock,
  salad: Salad,
  mapPin: MapPin,
  shieldCheck: ShieldCheck,
};

export function FeaturesSection() {
  return (
    <section id="features" className="border-y border-cream-300/70 bg-white py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Designed For Campus Life"
          title="Every detail structured for smarter meal decisions"
          description="Rather than cluttering the interface with fake data or simulated checkouts, CampusBite AI focuses on clean foundations built around how students actually choose food."
        />

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = iconMap[feature.icon];
            return (
              <Card key={feature.id} interactive className="flex flex-col gap-4 bg-cream-50/60">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <Badge variant="cream">{feature.tag}</Badge>
                </div>

                <div className="space-y-2">
                  <h3 className="text-lg font-bold tracking-tight text-ink-900">{feature.title}</h3>
                  <p className="text-sm leading-relaxed text-ink-500">{feature.description}</p>
                </div>
              </Card>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
