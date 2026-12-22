import { Link } from 'react-router-dom'

export type StatusCard = {
  id: string
  label: string
  count: number
  target: string
}

export function StatusCardGrid({ cards }: { cards: StatusCard[] }) {
  return (
    <div className="dashboard-cards">
      {cards.map((card) => (
        <Link className="dashboard-card" key={card.id} to={card.target}>
          <strong>{card.count}</strong>
          <span>{card.label}</span>
        </Link>
      ))}
    </div>
  )
}
