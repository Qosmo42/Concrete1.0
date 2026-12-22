import { BadgeCheck, MapPin, PackageCheck, Handshake, Mail, Phone, Hash } from 'lucide-react';
import { siteInfo } from '../data/site';
import { products } from '../data/products';

const POINTS = [
  {
    icon: <PackageCheck size={22} />,
    title: 'विविध Product Range',
    text: `${products.length}+ Products – Electronics से लेकर Kitchen और Mobile Accessories तक।`,
  },
  {
    icon: <BadgeCheck size={22} />,
    title: 'भरोसेमंद Quality',
    text: 'ग्राहकों की ज़रूरत के अनुसार चुने गए टिकाऊ और उपयोगी Products।',
  },
  {
    icon: <Handshake size={22} />,
    title: 'सीधा और आसान संपर्क',
    text: 'Seller से सीधे बात करें – कोई बीच-विलक की ज़रूरत नहीं।',
  },
];

export default function AboutSeller() {
  return (
    <section className="section section-alt" id="about">
      <div className="container about-grid">
        <div className="about-text">
          <span className="section-tag">About Us</span>
          <h2 className="section-title">
            Hindustan Enterprises के <span>बारे में</span>
          </h2>
          <p>
            <b>Hindustan Enterprises</b> एक स्थानीय Business है जो विभिन्न प्रकार के Products का
            प्रदर्शन और विज्ञापन करता है। हमारा उद्देश्य ग्राहकों को एक ही जगह पर उपलब्ध Products की
            जानकारी सरल, स्पष्ट और आसान तरीके से पहुँचाना है।
          </p>
          <p>
            इस वेबसाइट पर आप Electronics, Home Appliances, Kitchen Appliances, Mobile &amp;
            Accessories और अन्य Products को उनकी Category के अनुसार देख सकते हैं और किसी भी
            Product पर Click करके उसकी पूरी जानकारी प्राप्त कर सकते हैं।
          </p>

          <div className="about-points">
            {POINTS.map((p) => (
              <div className="about-point" key={p.title}>
                <span className="ic">{p.icon}</span>
                <span>
                  <b>{p.title}</b>
                  <span>{p.text}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <aside className="seller-card">
          <div className="seller-avatar" aria-hidden="true">
            AP
          </div>
          <h3>{siteInfo.sellerName}</h3>
          <p className="role">
            Seller &amp; Proprietor – {siteInfo.businessName}
          </p>

          <div className="seller-info">
            <div>
              <MapPin size={18} />
              <span>{siteInfo.address}</span>
            </div>
            <div>
              <Hash size={18} />
              <span>Code Number: {siteInfo.sellerCode}</span>
            </div>
            <div>
              <Phone size={18} />
              <span>{siteInfo.mobile}</span>
            </div>
            <div>
              <Mail size={18} />
              <span style={{ wordBreak: 'break-all' }}>{siteInfo.email}</span>
            </div>
            <div>
              <BadgeCheck size={18} />
              <span>
                Business Type: {siteInfo.businessType}
                <br />
                Serving customers since {siteInfo.establishedYear}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
