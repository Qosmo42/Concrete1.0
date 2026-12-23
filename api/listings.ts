import { parseRentCastQuery, rentCastProxyResult } from '../server/rentcast'

type VercelRequest = { method?: string; url?: string }
type VercelResponse = { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void }
declare const process: { env: Record<string, string | undefined> }

/** Vercel serverless handler: GET /api/listings?lat=...&lng=...&radius=3&limit=15 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') { res.statusCode = 405; res.end(JSON.stringify({ source: 'error', listings: [], message: 'Method not allowed' })); return }
  const url = new URL(req.url ?? '/api/listings', 'http://localhost')
  const query = parseRentCastQuery(url.searchParams)
  if (!query) { res.statusCode = 400; res.end(JSON.stringify({ source: 'error', listings: [], message: 'Valid U.S. lat/lng coordinates are required' })); return }
  const result = await rentCastProxyResult(query, process.env.RENTCAST_API_KEY)
  res.statusCode = result.status
  res.end(JSON.stringify(result.body))
}
