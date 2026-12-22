import { MapPin, User, Phone, Mail, Hash, Facebook, Instagram, Youtube } from 'lucide-react';
import { siteInfo, contactInfo } from '../data/site';
import { categories } from '../data/products';

const year = new Date().getFullYear();

export default function Footer() {
  const social = [
    { href: siteInfo.social.facebook, icon: <Facebook size={18} />, label: 'Facebook' },
    { href: siteInfo.social.instagram, icon: <Instagram size={18} />, label: 'Instagram' },
    { href: siteInfo.social.youtube, icon: <Youtube size={18} />, label: 'YouTube' },
  ].filter((s) => s.href);

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="brand" style={{ marginBottom: 16 }}>
              <span className="brand-mark" aria-hidden="true">
                HE
              </span>
              <span className="brand-text">
                <span className="brand-name">Hindustan Enterprises</span>
                <span className="brand-sub" style={{ color: '#cbb9b9' }}>
                  {siteInfo.tagline}
                </span>
              </span>
            </div>
            <p style={{ margin: 0 }}>
              विभिन्न प्रकार के Products का आधुनिक Online Showcase। ग्राहक उपलब्ध Products को देख
              सकते हैं और उनकी जानकारी प्राप्त कर सकते हैं।
            </p>

            {social.length > 0 && (
              <div className="footer-social">
                {social.map((s) => (
                  <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label}>
                    {s.icon}
                  </a>
                ))}
              </div>
            )}
          </div>

          <div>
            <h4>Quick Links</h4>
            <ul>
              <li>
                <a href="#home">Home</a>
              </li>
              <li>
                <a href="#categories">Categories</a>
              </li>
              <li>
                <a href="#products">Products</a>
              </li>
              <li>
                <a href="#about">About</a>
              </li>
              <li>
                <a href="#contact">Contact</a>
              </li>
            </ul>
          </div>

          <div>
            <h4>Product Categories</h4>
            <ul>
              {categories
                .filter((c) => c.id !== 'all')
                .map((c) => (
                  <li key={c.id}>
                    <a href="#products">
                      {c.emoji} {c.label}
                    </a>
                  </li>
                ))}
            </ul>
          </div>
        </div>

        <div className="footer-grid" style={{ marginTop: 36, gridTemplateColumns: '1fr 1fr' }}>
          <div>
            <h4>Seller</h4>
            <ul>
              <li>
                <User size={15} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 8 }} />
                {siteInfo.sellerName}
              </li>
              <li>
                <MapPin size={15} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 8 }} />
                {contactInfo.addressLines.join(', ')}
              </li>
              <li>
                <Hash size={15} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 8 }} />
                Code Number: {siteInfo.sellerCode}
              </li>
              <li>
                <Phone size={15} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 8 }} />
                <a href={`tel:${siteInfo.mobile}`}>{siteInfo.mobile}</a>
              </li>
              <li>
                <Mail size={15} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 8 }} />
                <a href={`mailto:${siteInfo.email}`} style={{ wordBreak: 'break-all' }}>
                  {siteInfo.email}
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h4>Business</h4>
            <ul>
              <li>{siteInfo.businessName}</li>
              <li>{siteInfo.businessType}</li>
              <li>Website Type: Single Page Static Website</li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            © {year} {siteInfo.businessName}. All Rights Reserved.
          </span>
          <span>
            Seller: {siteInfo.sellerName} • {siteInfo.address}
          </span>
        </div>
      </div>
    </footer>
  );
}
