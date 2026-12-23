import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { CORE_PROJECTS, type NgoProject, type ProjectCategory } from '../data/inamigosData';
import { ResilientImage } from './ResilientImage';

const FILTER_OPTIONS: { id: ProjectCategory; label: string }[] = [
  { id: 'all', label: 'All Projects' },
  { id: 'humanitarian', label: 'Humanitarian & Animal Care' },
  { id: 'education', label: 'Education & Youth' },
  { id: 'empowerment', label: 'Women & Ecology' },
];

interface ProjectsDossierProps {
  onSelectCauseForAction: (projectName: string) => void;
}

export function ProjectsDossier({ onSelectCauseForAction }: ProjectsDossierProps) {
  const [activeFilter, setActiveFilter] = useState<ProjectCategory>('all');
  const [selectedId, setSelectedId] = useState<string>(CORE_PROJECTS[0].id);

  const visibleProjects =
    activeFilter === 'all'
      ? CORE_PROJECTS
      : CORE_PROJECTS.filter((project) => project.category === activeFilter);

  const activeProject: NgoProject =
    visibleProjects.find((p) => p.id === selectedId) ?? visibleProjects[0];

  const handleFilterChange = (category: ProjectCategory) => {
    setActiveFilter(category);
    const nextList =
      category === 'all'
        ? CORE_PROJECTS
        : CORE_PROJECTS.filter((project) => project.category === category);
    if (nextList.length > 0 && !nextList.some((p) => p.id === selectedId)) {
      setSelectedId(nextList[0].id);
    }
  };

  return (
    <section id="projects" className="py-20 border-b border-[#DEDFD4]">
      <div className="max-w-6xl mx-auto px-6">
        {/* Section Heading & Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-10 border-b border-[#DEDFD4]">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-[#165735]">
              Ongoing Initiatives · Six Core Causes
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#1C1917] [text-wrap:balance]">
              Different causes. The same grassroots care.
            </h2>
            <p className="mt-3 text-base text-[#57534E] leading-relaxed">
              Every InAmigos Foundation project addresses a specific community need—combining direct
              field distribution, neighbourhood learning circles, and youth leadership across India.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter projects by focus area"
            className="flex flex-wrap items-center gap-1 p-1 bg-[#EFECE3] border border-[#DEDFD4] rounded-lg self-start lg:self-auto"
          >
            {FILTER_OPTIONS.map((tab) => {
              const isActive = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleFilterChange(tab.id)}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#FFFFFF] text-[#1C1917] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Project Editorial Spotlight */}
        <div className="mt-10 bg-[#FFFFFF] border border-[#DEDFD4] rounded-xl overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <figure className="lg:col-span-6 flex flex-col bg-[#F1EFE6] border-b lg:border-b-0 lg:border-r border-[#DEDFD4]">
              <div className="aspect-video lg:aspect-auto lg:flex-1 w-full overflow-hidden">
                <ResilientImage
                  src={activeProject.image}
                  alt={activeProject.imageAlt}
                  fallbackTitle={activeProject.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="px-5 py-3 text-xs font-display italic text-[#57534E] border-t border-[#DEDFD4] bg-[#FAF9F4]">
                {activeProject.caption}
              </figcaption>
            </figure>

            <div className="lg:col-span-6 p-7 sm:p-9 flex flex-col justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E]">
                  <span className="font-mono text-[#165735] font-medium">
                    {activeProject.index}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase tracking-wider font-medium text-[#165735]">
                    {activeProject.focusArea}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{activeProject.hashtag}</span>
                </div>

                <h3 className="mt-3 font-display text-2xl sm:text-3xl font-medium text-[#1C1917] [text-wrap:balance]">
                  {activeProject.name}
                </h3>
                <p className="mt-1 font-display italic text-base text-[#57534E]">
                  {activeProject.headline}
                </p>

                <dl className="mt-6 divide-y divide-[#DEDFD4] border-t border-b border-[#DEDFD4]">
                  <div className="py-3.5">
                    <dt className="text-xs uppercase tracking-wider font-medium text-[#57534E]">
                      Objective & Purpose
                    </dt>
                    <dd className="mt-1 text-sm text-[#1C1917] leading-relaxed">
                      {activeProject.objective}
                    </dd>
                  </div>

                  <div className="py-3.5">
                    <dt className="text-xs uppercase tracking-wider font-medium text-[#57534E]">
                      On-Ground Activities
                    </dt>
                    <dd className="mt-2 space-y-1.5">
                      {activeProject.activities.map((activity) => (
                        <div key={activity} className="flex items-start gap-2 text-sm text-[#1C1917]">
                          <Check
                            className="w-4 h-4 text-[#165735] mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{activity}</span>
                        </div>
                      ))}
                    </dd>
                  </div>

                  <div className="py-3.5">
                    <dt className="text-xs uppercase tracking-wider font-medium text-[#57534E]">
                      Social Impact
                    </dt>
                    <dd className="mt-1 text-sm text-[#1C1917] leading-relaxed">
                      {activeProject.socialImpact}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div>
                  <p className="font-mono tabular-nums text-2xl font-medium text-[#165735]">
                    {activeProject.reachStat}
                  </p>
                  <p className="text-xs text-[#57534E]">{activeProject.reachLabel}</p>
                </div>

                <a
                  href="#get-involved"
                  onClick={() => onSelectCauseForAction(activeProject.name)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#ED5826] rounded-lg hover:bg-[#C94316] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Join {activeProject.name}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* All Visible Projects Editorial Grid */}
        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleProjects.map((project) => {
            const isSelected = project.id === activeProject.id;
            return (
              <article
                key={project.id}
                className={`flex flex-col bg-[#FFFFFF] rounded-xl overflow-hidden border transition-colors ${
                  isSelected
                    ? 'border-[#165735] ring-1 ring-[#165735]/30'
                    : 'border-[#DEDFD4] hover:border-[#A8A99D]'
                }`}
              >
                <div className="aspect-video w-full overflow-hidden bg-[#F1EFE6] border-b border-[#DEDFD4]">
                  <ResilientImage
                    src={project.image}
                    alt={project.imageAlt}
                    fallbackTitle={project.name}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="p-6 flex flex-col flex-1 justify-between gap-5">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#57534E]">
                      <span className="font-mono text-[#165735] font-medium">{project.index}</span>
                      <span aria-hidden="true">·</span>
                      <span>{project.focusArea}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{project.reachStat}</span>
                    </div>

                    <h3 className="mt-2 font-display text-xl font-medium text-[#1C1917]">
                      {project.name}
                    </h3>
                    <p className="mt-2 text-sm text-[#57534E] leading-relaxed">
                      {project.shortDescription}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#DEDFD4] flex items-center justify-between gap-4">
                    <span className="text-xs font-mono text-[#57534E]">{project.hashtag}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedId(project.id)}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-[#165735] hover:text-[#113D26] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{isSelected ? 'Viewing Dossier' : 'View Impact'}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
