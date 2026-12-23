export async function request(url: string) {
  const result = await fetch(url, { method: 'POST' })
  if (!result.ok) throw new Error('Request failed')
  return result.json()
}
