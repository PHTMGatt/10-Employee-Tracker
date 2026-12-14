/**
 * Our Minions: menu actions.
 *
 * Every action takes `db` (anything with a pg-style `query(sql, params)`)
 * and `prompt` (inquirer.prompt), so the tests can pass fakes.
 */

const EMPLOYEE_SELECT = `SELECT employees.id, employees.first_name, employees.last_name, roles.title,
  department.department_name, roles.salary,
  CONCAT(manager.first_name, ' ', manager.last_name) AS manager
FROM employees
JOIN roles ON employees.role_id = roles.id
JOIN department ON roles.department_id = department.id
LEFT JOIN employees manager ON employees.manager_id = manager.id`;

const MENU = [
  'View All Departments',
  'View All Roles',
  'View All Employees',
  'Add a Department',
  'Add a Role',
  'Add an Employee',
  'Update an Employee Role',
  'Update employee managers.',
  'View employees by manager.',
  'View employees by department.',
  'Delete departments, roles, and employees.',
  'Exit',
];

const required = (label) => (value) =>
  String(value ?? '').trim() ? true : `${label} cannot be blank.`;

const validSalary = (value) => {
  const text = String(value ?? '').trim();
  return /^\d{1,8}(\.\d{1,2})?$/.test(text)
    ? true
    : 'Enter a salary as a number, e.g. 55000 or 55000.50.';
};

const fullName = (row) => `${row.first_name} ${row.last_name}`;

// Returns false (and says why) when a pick list would be empty;
// inquirer can't show an empty list.
const hasChoices = (choices, what) => {
  if (choices.length) return true;
  console.log(`There are no ${what} yet.`);
  return false;
};

const show = (rows) => console.table(rows);

const viewDepartments = async (db) => {
  show((await db.query('SELECT * FROM department ORDER BY id')).rows);
};

const viewRoles = async (db) => {
  show(
    (
      await db.query(
        'SELECT roles.id, roles.title, roles.salary, department.department_name FROM roles JOIN department ON roles.department_id = department.id ORDER BY roles.id'
      )
    ).rows
  );
};

const viewEmployees = async (db) => {
  show((await db.query(`${EMPLOYEE_SELECT} ORDER BY employees.id`)).rows);
};

const departmentChoices = async (db) =>
  (await db.query('SELECT * FROM department ORDER BY id')).rows.map((d) => ({
    name: d.department_name,
    value: d.id,
  }));

const roleChoices = async (db) =>
  (await db.query('SELECT * FROM roles ORDER BY id')).rows.map((r) => ({
    name: r.title,
    value: r.id,
  }));

const employeeChoices = async (db) =>
  (await db.query('SELECT * FROM employees ORDER BY id')).rows.map((e) => ({
    name: fullName(e),
    value: e.id,
  }));

const addDepartment = async (db, prompt) => {
  const { departmentName } = await prompt({
    type: 'input',
    name: 'departmentName',
    message: 'What is the name of the new department?',
    validate: required('Department name'),
  });
  const name = departmentName.trim();
  await db.query('INSERT INTO department (department_name) VALUES ($1)', [name]);
  console.log(`Department '${name}' added successfully!`);
  await viewDepartments(db);
};

const addRole = async (db, prompt) => {
  const departments = await departmentChoices(db);
  if (!hasChoices(departments, 'departments; add one first')) return;

  const { title, salary, departmentId } = await prompt([
    { type: 'input', name: 'title', message: 'What is the title of the new role?', validate: required('Title') },
    { type: 'input', name: 'salary', message: 'What is the salary for this role?', validate: validSalary },
    { type: 'list', name: 'departmentId', message: 'Which department does this role belong to?', choices: departments },
  ]);

  await db.query('INSERT INTO roles (title, salary, department_id) VALUES ($1, $2, $3)', [
    title.trim(),
    String(salary).trim(),
    departmentId,
  ]);
  console.log(`Role '${title.trim()}' added successfully!`);
  await viewRoles(db);
};

const addEmployee = async (db, prompt) => {
  const roles = await roleChoices(db);
  if (!hasChoices(roles, 'roles; add one first')) return;
  const managers = [{ name: 'None', value: null }, ...(await employeeChoices(db))];

  const { firstName, lastName, roleId, managerId } = await prompt([
    { type: 'input', name: 'firstName', message: "What is the employee's first name?", validate: required('First name') },
    { type: 'input', name: 'lastName', message: "What is the employee's last name?", validate: required('Last name') },
    { type: 'list', name: 'roleId', message: "What is the employee's role?", choices: roles },
    { type: 'list', name: 'managerId', message: "Who is the employee's manager?", choices: managers },
  ]);

  await db.query(
    'INSERT INTO employees (first_name, last_name, role_id, manager_id) VALUES ($1, $2, $3, $4)',
    [firstName.trim(), lastName.trim(), roleId, managerId]
  );
  console.log(`Employee ${firstName.trim()} ${lastName.trim()} added successfully!`);
  await viewEmployees(db);
};

const updateEmployeeRole = async (db, prompt) => {
  const employees = await employeeChoices(db);
  if (!hasChoices(employees, 'employees')) return;
  const roles = await roleChoices(db);
  if (!hasChoices(roles, 'roles')) return;

  const { employeeId, roleId } = await prompt([
    { type: 'list', name: 'employeeId', message: "Which employee's role would you like to update?", choices: employees },
    { type: 'list', name: 'roleId', message: "What is the employee's new role?", choices: roles },
  ]);

  await db.query('UPDATE employees SET role_id = $1 WHERE id = $2', [roleId, employeeId]);
  console.log('Employee role updated successfully!');
  await viewEmployees(db);
};

const updateEmployeeManager = async (db, prompt) => {
  const employees = await employeeChoices(db);
  if (!hasChoices(employees, 'employees')) return;

  const { employeeId } = await prompt({
    type: 'list',
    name: 'employeeId',
    message: "Which employee's manager would you like to update?",
    choices: employees,
  });
  // An employee can't manage themselves.
  const { managerId } = await prompt({
    type: 'list',
    name: 'managerId',
    message: "Who is the employee's new manager?",
    choices: [{ name: 'None', value: null }, ...employees.filter((e) => e.value !== employeeId)],
  });

  await db.query('UPDATE employees SET manager_id = $1 WHERE id = $2', [managerId, employeeId]);
  console.log('Employee manager updated successfully!');
  await viewEmployees(db);
};

// Anyone who manages at least one person, not only top-level managers.
const viewEmployeesByManager = async (db, prompt) => {
  const managers = (
    await db.query(
      'SELECT * FROM employees WHERE id IN (SELECT manager_id FROM employees WHERE manager_id IS NOT NULL) ORDER BY id'
    )
  ).rows.map((m) => ({ name: fullName(m), value: m.id }));
  if (!hasChoices(managers, 'managers')) return;

  const { managerId } = await prompt({
    type: 'list',
    name: 'managerId',
    message: 'Select a manager to view their employees:',
    choices: managers,
  });
  show((await db.query(`${EMPLOYEE_SELECT} WHERE employees.manager_id = $1 ORDER BY employees.id`, [managerId])).rows);
};

const viewEmployeesByDepartment = async (db, prompt) => {
  const departments = await departmentChoices(db);
  if (!hasChoices(departments, 'departments')) return;

  const { departmentId } = await prompt({
    type: 'list',
    name: 'departmentId',
    message: 'Select a department to view its employees:',
    choices: departments,
  });
  show((await db.query(`${EMPLOYEE_SELECT} WHERE department.id = $1 ORDER BY employees.id`, [departmentId])).rows);
};

const confirm = async (prompt, message) =>
  (await prompt({ type: 'confirm', name: 'ok', message, default: false })).ok;

// The schema cascades: deleting a department deletes its roles, and deleting
// a role deletes its employees. Say exactly what will go before doing it.
const deleteDepartment = async (db, prompt) => {
  const departments = await departmentChoices(db);
  if (!hasChoices(departments, 'departments')) return;
  const { departmentId } = await prompt({
    type: 'list',
    name: 'departmentId',
    message: 'Select a department to delete:',
    choices: departments,
  });
  const { rows } = await db.query(
    `SELECT (SELECT COUNT(*) FROM roles WHERE department_id = $1) AS roles,
            (SELECT COUNT(*) FROM employees JOIN roles ON employees.role_id = roles.id WHERE roles.department_id = $1) AS employees`,
    [departmentId]
  );
  const { roles = 0, employees = 0 } = rows[0] || {};
  const name = departments.find((d) => d.value === departmentId)?.name;
  if (!(await confirm(prompt, `Delete '${name}' and its ${roles} role(s) and ${employees} employee(s)?`))) {
    console.log('Nothing deleted.');
    return;
  }
  await db.query('DELETE FROM department WHERE id = $1', [departmentId]);
  console.log('Department deleted successfully!');
  await viewDepartments(db);
};

const deleteRole = async (db, prompt) => {
  const roles = await roleChoices(db);
  if (!hasChoices(roles, 'roles')) return;
  const { roleId } = await prompt({ type: 'list', name: 'roleId', message: 'Select a role to delete:', choices: roles });
  const { rows } = await db.query('SELECT COUNT(*) AS employees FROM employees WHERE role_id = $1', [roleId]);
  const employees = rows[0]?.employees ?? 0;
  const name = roles.find((r) => r.value === roleId)?.name;
  if (!(await confirm(prompt, `Delete '${name}' and its ${employees} employee(s)?`))) {
    console.log('Nothing deleted.');
    return;
  }
  await db.query('DELETE FROM roles WHERE id = $1', [roleId]);
  console.log('Role deleted successfully!');
  await viewRoles(db);
};

const deleteEmployee = async (db, prompt) => {
  const employees = await employeeChoices(db);
  if (!hasChoices(employees, 'employees')) return;
  const { employeeId } = await prompt({
    type: 'list',
    name: 'employeeId',
    message: 'Select an employee to delete:',
    choices: employees,
  });
  const name = employees.find((e) => e.value === employeeId)?.name;
  if (!(await confirm(prompt, `Delete ${name}? Anyone they manage will have no manager.`))) {
    console.log('Nothing deleted.');
    return;
  }
  await db.query('DELETE FROM employees WHERE id = $1', [employeeId]);
  console.log('Employee deleted successfully!');
  await viewEmployees(db);
};

const deleteMenu = async (db, prompt) => {
  const { what } = await prompt({
    type: 'list',
    name: 'what',
    message: 'What would you like to delete?',
    choices: ['Department', 'Role', 'Employee', 'Back'],
  });
  if (what === 'Department') await deleteDepartment(db, prompt);
  else if (what === 'Role') await deleteRole(db, prompt);
  else if (what === 'Employee') await deleteEmployee(db, prompt);
};

const ACTIONS = {
  'View All Departments': viewDepartments,
  'View All Roles': viewRoles,
  'View All Employees': viewEmployees,
  'Add a Department': addDepartment,
  'Add a Role': addRole,
  'Add an Employee': addEmployee,
  'Update an Employee Role': updateEmployeeRole,
  'Update employee managers.': updateEmployeeManager,
  'View employees by manager.': viewEmployeesByManager,
  'View employees by department.': viewEmployeesByDepartment,
  'Delete departments, roles, and employees.': deleteMenu,
};

// A loop, not recursion, and one failed action (bad input, lost
// connection) reports the error and returns to the menu instead of crashing.
const runMenu = async (db, prompt) => {
  for (;;) {
    const { action } = await prompt({
      type: 'list',
      name: 'action',
      message: 'What would you like to do?',
      choices: MENU,
    });
    if (action === 'Exit') return;
    try {
      await ACTIONS[action](db, prompt);
    } catch (err) {
      console.error(`Could not complete '${action}': ${err.message}`);
    }
  }
};

module.exports = {
  MENU,
  ACTIONS,
  runMenu,
  validSalary,
  required,
  deleteDepartment,
  deleteRole,
  deleteEmployee,
  deleteMenu,
  updateEmployeeManager,
  viewEmployeesByManager,
  addRole,
};
