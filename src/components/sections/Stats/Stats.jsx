import { STATS } from '../../../data/stats';
import { useInView } from '../../../hooks/useInView';
import { Container } from '../../common/Container';
import { Counter } from './Counter';

export function Stats() {
  const [ref, isInView] = useInView({ threshold: 0.25 });

  return (
    <section
      ref={ref}
      aria-label="Symposium key statistics"
      className="border-y border-border bg-surface/60 py-12 sm:py-16"
    >
      <Container>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
          {STATS.map((stat) => (
            <Counter key={stat.id} {...stat} shouldStart={isInView} />
          ))}
        </div>
      </Container>
    </section>
  );
}
