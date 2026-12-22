// Run only on the integrator's server. Establish account and hostname from trusted
// server context, never from browser-supplied identity or an arbitrary Host header.
import { createHmac } from 'node:crypto'
export function counter(db, product, domains, secret) {
  if (!secret || secret.length < 32 || !product || !domains.length) throw Error('Missing configuration')
  db.exec(
    'CREATE TABLE IF NOT EXISTS activity(product TEXT, month TEXT, domain TEXT, subject TEXT, PRIMARY KEY(product,month,domain,subject))',
  )
  return {
    record(account, domain, now = new Date()) {
      if (typeof account !== 'string' || !account.trim() || !domains.includes(domain))
        throw Error('Unknown account or domain')
      const month = now.toISOString().slice(0, 7)
      const subject = createHmac('sha256', secret)
        .update(JSON.stringify([product, month, account]))
        .digest('hex')
      db.prepare('INSERT OR IGNORE INTO activity VALUES (?,?,?,?)').run(product, month, domain, subject)
    },
    report(month) {
      const mau = db
        .prepare('SELECT count(DISTINCT subject) n FROM activity WHERE product=? AND month=?')
        .get(product, month).n
      const counts = db
        .prepare('SELECT domain,count(*) n FROM activity WHERE product=? AND month=? GROUP BY domain')
        .all(product, month)
      return { product, month, mau, domains: Object.fromEntries(counts.map((x) => [x.domain, x.n])) }
    },
    purge(month) {
      return db.prepare('DELETE FROM activity WHERE product=? AND month=?').run(product, month).changes
    },
  }
}
