const student = {
  name: 'Takhirov Sanzharbek',
  group: 'SE-2531',
  variant: 0,
};

const resource = 'tasks';
const base = `/api/${resource}`;
const filterField = 'status';
const fields = {
  title: { type: 'string', required: true, maxLength: 100 },
  description: { type: 'string' },
  status: { type: 'enum', required: true, values: ['todo', 'in-progress', 'done'] },
  dueDate: { type: 'date' },
};

module.exports = { student, resource, base, filterField, fields };
