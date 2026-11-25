import { pool } from './pool.js'

export async function withTransaction(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const hasil = await fn(client)
    await client.query('COMMIT')
    return hasil
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}