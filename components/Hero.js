import { ArrowRight, BadgeCheck, Sparkles, Truck } from 'lucide-react';
import { siteInfo } from '../data/site';
import { products } from '../data/products';

export default function Hero() {
  return (
    <section className="hero" id="home">
      <div className="container hero-grid">
        <div className="hero-copy">
          <span className="hero-badge">
            <Sparkles size={15} /> {siteInfo.tagline}
          </span>

          <h1>
            Hindustan Enterprises
            <span className="outline">Quality Products</span>
          </h1>

          <p className="lead">
            घर, दुकान और रोज़मर्रा के उपयोग के लिए Electronics, Home Appliances, Kitchen Appliances,
            Mobile &amp; Accessories और अन्य उपयोगी Products का बेहतरीन Collection – एक ही जगह
            देखें।
          </p>

          <div className="hero-actions">
            <a href="#products" className="btn btn-white">
              Explore Products <ArrowRight size={18} />
            </a>
            <a href="#contact" className="btn btn-ghost">
              Contact Us
            </a>
          </div>

          <div className="hero-stats">
            <div className="stat">
              <b>{products.length}+</b>
              <span>Products</span>
            </div>
            <div className="stat">
              <b>5</b>
              <span>Categories</span>
            </div>
            <div className="stat">
              <b>{siteInfo.establishedYear}</b>
              <span>Since</span>
            </div>
          </div>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="hero-main-card">
            <div>
              <div className="logo-ring">HE</div>
              <p>Hindustan Enterprises</p>
            </div>
          </div>

          <div className="hero-card c1">
            <span className="ic">
              <BadgeCheck size={22} />
            </span>
            <span>
              <b>Trusted Quality</b>
              <small>Verified Products</small>
            </span>
          </div>

          <div className="hero-card c2">
            <span className="ic">
              <Sparkles size={22} />
            </span>
            <span>
              <b>Wide Range</b>
              <small>5 Product Categories</small>
            </span>
          </div>

          <div className="hero-card c3">
            <span className="ic">
              <Truck size={22} />
            </span>
            <span>
              <b>Local Support</b>
              <small>Gorakhpur, U.P.</small>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
