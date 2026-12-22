require('dotenv').config();
const pool = require('./config/db');
const employees = require('./models/Auth/employee/employee-register');
const { validateEmployeeRegister } = require('./utils/validation');

async function createAdmin() {
  const { value, error } = validateEmployeeRegister({
    first_name: process.env.ADMIN_FIRST_NAME,
    last_name: process.env.ADMIN_LAST_NAME,
    email: process.env.ADMIN_EMAIL,
    mobile_number: process.env.ADMIN_MOBILE,
    password: process.env.ADMIN_PASSWORD,
    status: 'Active',
    status_remarks: 'Initial administrator',
    designation: 'Sub Super Admin',
    department: 'IT.Tech',
    app_roles: 'admin',
  });
  if (error) throw error;
  const existing = await pool.query("SELECT 1 FROM employees WHERE app_roles='admin' LIMIT 1");
  if (existing.rows.length) throw new Error('An administrator already exists');
  const admin = await employees.register({ ...value, full_name: value.first_name + ' ' + value.last_name });
  console.log('Created administrator', admin.employee_id);
}

if (require.main === module) {
  createAdmin().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  }).finally(() => pool.end());
}

module.exports = createAdmin;
