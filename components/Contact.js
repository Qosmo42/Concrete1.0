import { MapPin, User, Phone, MessageCircle, Mail, ArrowUpRight, Hash } from 'lucide-react';
import { siteInfo, contactInfo } from '../data/site';

const hasPhone = Boolean(siteInfo.mobile);
const hasWhatsApp = Boolean(siteInfo.whatsapp);
const hasEmail = Boolean(siteInfo.email);

export default function Contact() {
  return (
    <section className="section" id="contact">
      <div className="container">
        <span className="section-tag">Contact Us</span>
        <h2 className="section-title">
          हमसे <span>संपर्क करें</span>
        </h2>
        <p className="section-sub">
          किसी भी Product की जानकारी या उपलब्धता के लिए नीचे दिए गए माध्यम से हमसे संपर्क करें।
        </p>

        <div className="contact-grid">
          {/* सारी details एक ही जगह – Seller Name के नीचे */}
          <div className="contact-card">
            <span className="ic">
              <User size={26} />
            </span>
            <h3>Seller Name</h3>
            <p>
              <b>{siteInfo.sellerName}</b>
            </p>
            <p style={{ fontSize: 14 }}>
              {siteInfo.businessName} – {siteInfo.businessType}
            </p>

            <div className="contact-lines">
              <span>
                <Hash size={16} /> Code Number: {siteInfo.sellerCode}
              </span>

              {hasPhone && (
                <a href={`tel:${siteInfo.mobile}`}>
                  <Phone size={16} /> {siteInfo.mobile}
                </a>
              )}

              {hasWhatsApp && (
                <a
                  href={`https://wa.me/${siteInfo.whatsapp.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={16} /> {siteInfo.whatsapp} (WhatsApp)
                </a>
              )}

              {hasEmail && (
                <a href={`mailto:${siteInfo.email}`}>
                  <Mail size={16} /> <span style={{ wordBreak: 'break-all' }}>{siteInfo.email}</span>
                </a>
              )}
            </div>
          </div>

          <div className="contact-card">
            <span className="ic">
              <MapPin size={26} />
            </span>
            <h3>Business Address</h3>
            <p>
              {contactInfo.addressLines.map((line, i) => (
                <span key={line}>
                  {line}
                  {i < contactInfo.addressLines.length - 1 ? <br /> : null}
                </span>
              ))}
            </p>
            <a
              className="action"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${siteInfo.businessName}, ${siteInfo.address}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Map पर देखें <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
