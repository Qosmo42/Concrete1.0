const pool = require('../../config/db');

class OdLimitAllModel {
  static async getAllLimits() {
    const query = `
      SELECT o.*, c.full_name AS customer_name, c.wallet_balance AS user_wallet_balance
      FROM od_limit_manager o JOIN customers c USING (customer_id)
      ORDER BY customer_id ASC
    `;

    try {
      const client = await pool.connect();
      const result = await client.query(query);
      client.release();
      return result.rows;
    } catch (error) {
      throw error;
    }
  }
}

module.exports = OdLimitAllModel;
