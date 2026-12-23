import { Mail, MapPin, Phone } from 'lucide-react';
import { SITE_CONFIG } from '../../../config/site';
import { Card } from '../../common/Card';
import { Container } from '../../common/Container';
import { SectionHeading } from '../../common/SectionHeading';
import { RegisterForm } from './RegisterForm';

export function Contact() {
  return (
    <section id="register" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Register & Connect"
          title="Secure Your Spot at Inspiria 6.0"
          subtitle="Have questions about institutional delegations or sponsorships? Reach out to our desk."
        />

        <div className="grid gap-8 lg:grid-cols-2">
          <RegisterForm />

          <div className="flex flex-col gap-6">
            <Card className="space-y-4 p-6">
              <h3 className="font-heading text-lg font-bold text-text">Contact Details</h3>

              <div className="flex items-start gap-3 text-sm text-text-muted">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <p className="font-medium text-text">{SITE_CONFIG.venue.name}</p>
                  <p>{SITE_CONFIG.venue.address}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm text-text-muted">
                <Mail className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <a href={`mailto:${SITE_CONFIG.contact.email}`} className="hover:text-accent">
                  {SITE_CONFIG.contact.email}
                </a>
              </div>

              <div className="flex items-center gap-3 text-sm text-text-muted">
                <Phone className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <a href={`tel:${SITE_CONFIG.contact.phone}`} className="hover:text-accent">
                  {SITE_CONFIG.contact.phone}
                </a>
              </div>
            </Card>
          </div>
        </div>
      </Container>
    </section>
  );
}
