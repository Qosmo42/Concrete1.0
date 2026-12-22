import { useState } from 'react';
import { Code2, Database, Layout, Server, Wrench } from 'lucide-react';
import { SKILL_CATEGORIES } from '../data/portfolioData';
import { useReveal } from '../hooks/useReveal';
import SectionHeader from './SectionHeader';

const CATEGORY_ICONS = {
  programming: Code2,
  backend: Server,
  frontend: Layout,
  databases: Database,
  tools: Wrench,
};

export default function SkillsSection() {
  const [activeFilter, setActiveFilter] = useState('all');
  const { ref, isVisible } = useReveal();

  const visibleCategories =
    activeFilter === 'all'
      ? SKILL_CATEGORIES
      : SKILL_CATEGORIES.filter((cat) => cat.id === activeFilter);

  return (
    <section id="skills" className="section">
      <div className="container">
        <SectionHeader
          eyebrow="02 // Technical Skills"
          title="Technologies I build and learn with."
          subtitle="Grouped honestly by domain—spanning core programming languages, backend APIs, databases, frontend integration, and developer tooling."
        />

        <div className="skills-filter-bar" role="tablist" aria-label="Filter skills by category">
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'all'}
            className={`filter-pill ${activeFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => setActiveFilter('all')}
          >
            All Categories
          </button>
          {SKILL_CATEGORIES.map((category) => (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === category.id}
              className={`filter-pill ${activeFilter === category.id ? 'is-active' : ''}`}
              onClick={() => setActiveFilter(category.id)}
            >
              {category.title}
            </button>
          ))}
        </div>

        <div ref={ref} className={`skills-grid reveal ${isVisible ? 'is-visible' : ''}`}>
          {visibleCategories.map((category) => {
            const Icon = CATEGORY_ICONS[category.id] || Code2;
            const isWide =
              activeFilter !== 'all' || category.id === 'tools' || category.id === 'backend';

            return (
              <article
                key={category.id}
                className={`surface-card interactive-card skill-category-card ${
                  isWide && activeFilter === 'all' && category.id === 'tools' ? 'is-wide' : ''
                }`}
              >
                <div className="skill-cat-head">
                  <div className="skill-cat-title-wrap">
                    <span className="skill-cat-icon" aria-hidden="true">
                      <Icon size={19} />
                    </span>
                    <div>
                      <h3 className="skill-cat-title">{category.title}</h3>
                      <p className="skill-cat-sub">{category.subtitle}</p>
                    </div>
                  </div>
                </div>

                <div className="skill-items-grid">
                  {category.items.map((skill) => (
                    <div key={skill.name} className="skill-chip-card">
                      <div className="skill-chip-top">
                        <span>{skill.name}</span>
                      </div>
                      <span className="skill-chip-tag">{skill.tag}</span>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
