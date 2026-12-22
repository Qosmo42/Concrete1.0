import Navbar from '../components/Navbar';
import Hero from '../components/Hero';
import Categories from '../components/Categories';
import ProductGrid from '../components/ProductGrid';
import AboutSeller from '../components/AboutSeller';
import Contact from '../components/Contact';
import Footer from '../components/Footer';
import WhatsAppButton from '../components/WhatsAppButton';

export default function HomePage() {
  return (
    <>
      <Navbar />

      <main>
        <Hero />

        {/* Product Categories */}
        <section className="section" id="categories">
          <div className="container">
            <span className="section-tag">Product Categories</span>
            <h2 className="section-title">
              हर Category में <span>उपलब्ध Products</span>
            </h2>
            <p className="section-sub">
              Hindustan Enterprises के सभी Products को उनकी Category के अनुसार आसानी से देखें।
            </p>
            <Categories />
          </div>
        </section>

        {/* Product Listing */}
        <section className="section section-alt" id="products">
          <div className="container">
            <ProductGrid />
          </div>
        </section>

        {/* About Seller */}
        <AboutSeller />

        {/* Contact */}
        <Contact />
      </main>

      <WhatsAppButton />

      <Footer />
    </>
  );
}
