// Admin → Annonces: same form as teachers, with every audience (everyone, a role, a class, a person).
import SendNotification from '../../components/SendNotification'

export default function Announcements() {
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <header className="page-head"><h1>📢 Annonces et notifications</h1>
        <p className="faint">Arrive dans la cloche 🔔 de chaque destinataire, et en push sur les appareils qui l’ont activé. Envoi immédiat ou programmé.</p></header>
      <SendNotification />
    </div>
  )
}
