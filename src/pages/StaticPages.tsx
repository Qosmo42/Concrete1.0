import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { SeoHead } from '../components/SeoHead';
import { Sidebar } from '../components/Sidebar';
import { useSiteData } from '../context/SiteDataContext';
import { submitContactMessage } from '../services/cms';
import { FIELD_LIMITS } from '../utils/sanitize';

const PageShell: React.FC<{
  title: string;
  description: string;
  children: React.ReactNode;
}> = ({ title, description, children }) => (
  <PublicLayout>
    <SeoHead title={title} description={description} />
    <section className="border-b border-[#E4E5E9] bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <nav aria-label="Breadcrumb" className="text-xs text-[#6B7280] flex items-center gap-2">
          <Link to="/" className="hover:text-[#111318]">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-[#111318] font-medium">{title}</span>
        </nav>
        <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318]">
          {title}
        </h1>
        <p className="mt-3 text-base text-[#555B66] max-w-2xl leading-relaxed">{description}</p>
      </div>
    </section>

    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        <div className="lg:col-span-8 bg-white border border-[#E4E5E9] rounded-lg p-6 sm:p-10 article-prose">
          {children}
        </div>
        <div className="lg:col-span-4">
          <Sidebar />
        </div>
      </div>
    </section>
  </PublicLayout>
);

export const AboutPage: React.FC = () => {
  const { settings } = useSiteData();
  return (
    <PageShell
      title="About Prem Editor"
      description="Independent technology publication sharing practical AI prompts, creator templates, and clear workflow guides."
    >
      <p>
        <strong>{settings.siteName}</strong> exists to make daily creative production simpler. Whether you shoot reels on a smartphone, direct short AI video clips, design thumbnails, or test new editing tools, our guides cut straight to reusable steps.
      </p>
      <h2>What We Publish</h2>
      <ul>
        <li><strong>AI Video Prompts:</strong> Camera directions, motion pacing, and lighting recipes structured for repeatable results.</li>
        <li><strong>AI Photo Prompts:</strong> Editorial portrait framing, tactile still-life setups, and realistic optical cues.</li>
        <li><strong>Templates:</strong> Clean margin specs, color pairings, and reusable layout guides for faster publishing.</li>
        <li><strong>AI Tools &amp; Tech:</strong> Honest, clutter-free breakdowns of editing software, mobile apps, lightweight offline games, and creator gear.</li>
      </ul>
      <h2>Editorial Approach</h2>
      <p>
        Every article on {settings.siteName} is written originally and reviewed for clarity before publishing. Copyable prompt blocks include optional negative prompts so creators can adapt ideas quickly without starting from scratch.
      </p>
      <p>
        Have a prompt request, template suggestion, or correction? Reach out through our{' '}
        <Link to="/contact">Contact page</Link>.
      </p>
    </PageShell>
  );
};

export const ContactPage: React.FC = () => {
  const { settings } = useSiteData();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitted(false);

    if (name.trim().length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (subject.trim().length < 2) {
      setError('Please enter a subject.');
      return;
    }
    if (message.trim().length < FIELD_LIMITS.messageMin) {
      setError(`Please include a message of at least ${FIELD_LIMITS.messageMin} characters.`);
      return;
    }

    setSubmitting(true);
    try {
      await submitContactMessage({
        name: name.trim(),
        email: email.trim(),
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubmitted(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch {
      setError('Could not send your message right now. Please try again or email us directly.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell
      title="Contact Us"
      description="Send a question, feedback, partnership inquiry, or tutorial request directly to the Prem Editor team."
    >
      <p>
        You can email us directly at <strong>{settings.contactEmail}</strong> or submit the form below. Messages are reviewed securely by our editorial administrators.
      </p>

      {submitted && (
        <div
          role="status"
          className="not-prose my-6 p-4 rounded-md border border-[#15803D]/30 bg-[#15803D]/5 text-[#14532D] flex items-start gap-3 text-sm"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Message received</p>
            <p className="mt-0.5 text-xs">Thank you for contacting Prem Editor. We will reply to your email shortly.</p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="not-prose my-6 p-4 rounded-md border border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#7F1D1D] text-sm"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="not-prose mt-6 space-y-5" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="contact-name" className="block text-xs font-semibold text-[#111318] mb-1.5">
              Full Name
            </label>
            <input
              id="contact-name"
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D7DE] rounded-md bg-[#FAFAFA] text-[#111318] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
              placeholder="Your name"
            />
          </div>
          <div>
            <label htmlFor="contact-email" className="block text-xs font-semibold text-[#111318] mb-1.5">
              Email Address
            </label>
            <input
              id="contact-email"
              type="email"
              required
              maxLength={180}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D7DE] rounded-md bg-[#FAFAFA] text-[#111318] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
              placeholder="you@example.com"
            />
          </div>
        </div>

        <div>
          <label htmlFor="contact-subject" className="block text-xs font-semibold text-[#111318] mb-1.5">
            Subject
          </label>
          <input
            id="contact-subject"
            type="text"
            required
            maxLength={160}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D7DE] rounded-md bg-[#FAFAFA] text-[#111318] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
            placeholder="Prompt request, partnership, or feedback"
          />
        </div>

        <div>
          <label htmlFor="contact-message" className="block text-xs font-semibold text-[#111318] mb-1.5">
            Message
          </label>
          <textarea
            id="contact-message"
            required
            rows={5}
            maxLength={FIELD_LIMITS.messageMax}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-[#D4D7DE] rounded-md bg-[#FAFAFA] text-[#111318] focus:outline-none focus:border-[#1D4ED8] focus:bg-white resize-y"
            placeholder="Tell us how we can help..."
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="px-6 py-2.5 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors disabled:opacity-50 cursor-pointer"
        >
          {submitting ? 'Sending...' : 'Send Message'}
        </button>
      </form>
    </PageShell>
  );
};

export const PrivacyPolicyPage: React.FC = () => {
  const { settings } = useSiteData();
  return (
    <PageShell
      title="Privacy Policy"
      description="How Prem Editor collects, uses, and protects visitor and contributor information."
    >
      <p>Effective date: December 20, 2026</p>
      <h2>Information We Collect</h2>
      <p>
        Visitors can browse {settings.siteName}, search articles, and copy prompt blocks without creating an account. We only collect personal details when you voluntarily submit our contact form (name, email address, subject, and message) or when an authorized administrator or editor signs in via Google Authentication.
      </p>
      <h2>How Information Is Used</h2>
      <ul>
        <li>Contact form submissions are stored securely so our editorial team can respond to inquiries.</li>
        <li>Staff sign-in credentials are verified through Firebase Authentication and restricted by role permissions.</li>
        <li>We do not sell, rent, or trade visitor email addresses or contact records.</li>
      </ul>
      <h2>Third-Party Links &amp; Embeds</h2>
      <p>
        Articles may link to external tools, apps, or downloadable resources, and may include embedded video players (such as YouTube privacy-enhanced embeds). Those external sites maintain their own privacy policies.
      </p>
      <h2>Contact</h2>
      <p>
        If you would like to request deletion of a message you submitted, email us at <strong>{settings.contactEmail}</strong>.
      </p>
    </PageShell>
  );
};

export const DisclaimerPage: React.FC = () => {
  const { settings } = useSiteData();
  return (
    <PageShell
      title="Disclaimer"
      description="Important notes about prompts, tutorials, downloadable files, and third-party tools featured on Prem Editor."
    >
      <h2>General Information</h2>
      <p>
        All tutorials, AI prompts, editing templates, app recommendations, and tech guides on {settings.siteName} are published for educational and creative informational purposes. Generated media outputs vary across AI models, software versions, and user inputs.
      </p>
      <h2>Third-Party Products &amp; Downloads</h2>
      <p>
        References to external apps, games, hardware, or editing utilities belong to their respective creators and trademark owners. {settings.siteName} is not affiliated with third-party platforms unless explicitly stated. Always review licensing and usage terms before using generated outputs or external downloads in commercial projects.
      </p>
      <h2>Accuracy &amp; Updates</h2>
      <p>
        Software interfaces and AI model capabilities change rapidly. While we strive to keep every guide accurate and current, we make no guarantees regarding completeness or uninterrupted availability of external links.
      </p>
    </PageShell>
  );
};

export const NotFoundPage: React.FC = () => (
  <PublicLayout>
    <SeoHead title="Page Not Found" description="The page you requested does not exist on Prem Editor." />
    <div className="max-w-xl mx-auto px-4 py-24 text-center">
      <p className="font-mono text-xs text-[#6B7280] tabular-nums">404</p>
      <h1 className="mt-2 font-display text-3xl font-bold text-[#111318]">Page not found</h1>
      <p className="mt-3 text-sm text-[#555B66]">
        The page you are looking for might have been moved or removed.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex px-5 py-2.5 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors"
      >
        Back to Home
      </Link>
    </div>
  </PublicLayout>
);
