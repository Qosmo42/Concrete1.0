import { useState } from 'react';
import { FAQS } from '../../../data/faqs';
import { Container } from '../../common/Container';
import { SectionHeading } from '../../common/SectionHeading';
import { FAQItem } from './FAQItem';

export function FAQ() {
  const [openId, setOpenId] = useState(FAQS[0]?.id || null);

  const handleToggle = (id) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="faq" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Frequently Asked Questions"
          title="Everything You Need to Know"
          subtitle="Quick answers on eligibility, registration, schedules, and campus logistics."
        />

        <div className="mx-auto max-w-3xl space-y-3">
          {FAQS.map((faq) => (
            <FAQItem
              key={faq.id}
              faq={faq}
              isOpen={openId === faq.id}
              onToggle={() => handleToggle(faq.id)}
            />
          ))}
        </div>
      </Container>
    </section>
  );
}
