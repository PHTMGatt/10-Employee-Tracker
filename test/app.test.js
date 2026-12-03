// Fake db + scripted prompts; no PostgreSQL needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');

const quiet = () => {
  const saved = [console.log, console.table, console.error];
  const errors = [];
  console.log = console.table = () => {};
  console.error = (...a) => errors.push(a.join(' '));
  return { errors, restore: () => ([console.log, console.table, console.error] = saved) };
};

// db.query answers by matching SQL text; every call is recorded.
const fakeDb = (answers) => {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      for (const [pattern, result] of answers) {
        if (pattern.test(sql)) {
          if (result instanceof Error) throw result;
          return { rows: typeof result === 'function' ? result(params) : result };
        }
      }
      return { rows: [] };
    },
  };
};

// Each prompt() call takes the next scripted answer object. It also records
// the questions so tests can check the choices offered.
const scripted = (...answers) => {
  const asked = [];
  const prompt = async (q) => {
    asked.push(q);
    if (!answers.length) throw new Error('unexpected prompt');
    return answers.shift();
  };
  return { prompt, asked };
};

const DEPTS = [{ id: 1, department_name: 'Ops' }];
const EMPS = [
  { id: 1, first_name: 'Gru', last_name: 'X', manager_id: null },
  { id: 2, first_name: 'Kevin', last_name: 'M', manager_id: 1 },
];

test('delete menu reaches roles and employees, not only departments', async () => {
  const q = quiet();
  try {
    const db = fakeDb([
      [/FROM employees WHERE role_id/, [{ employees: 0 }]],
      [/FROM roles/, [{ id: 7, title: 'Minion' }]],
    ]);
    const { prompt } = scripted({ what: 'Role' }, { roleId: 7 }, { ok: true });
    await app.deleteMenu(db, prompt);
    assert.ok(db.calls.some((c) => /DELETE FROM roles/.test(c.sql) && c.params[0] === 7));

    const db2 = fakeDb([[/FROM employees/, EMPS]]);
    const s2 = scripted({ what: 'Employee' }, { employeeId: 2 }, { ok: true });
    await app.deleteMenu(db2, s2.prompt);
    assert.ok(db2.calls.some((c) => /DELETE FROM employees/.test(c.sql) && c.params[0] === 2));
  } finally {
    q.restore();
  }
});

test('deleting a department warns about cascaded rows and does nothing on No', async () => {
  const q = quiet();
  try {
    const db = fakeDb([
      [/COUNT/, [{ roles: '2', employees: '5' }]],
      [/FROM department/, DEPTS],
    ]);
    const { prompt, asked } = scripted({ departmentId: 1 }, { ok: false });
    await app.deleteDepartment(db, prompt);
    assert.match(asked[1].message, /2 role\(s\) and 5 employee\(s\)/);
    assert.equal(asked[1].default, false);
    assert.ok(!db.calls.some((c) => /DELETE/.test(c.sql)));
  } finally {
    q.restore();
  }
});

test('salary and names are validated before hitting the database', () => {
  assert.equal(app.validSalary('55000'), true);
  assert.equal(app.validSalary('55000.50'), true);
  assert.notEqual(app.validSalary('abc'), true);
  assert.notEqual(app.validSalary('-5'), true);
  assert.notEqual(app.validSalary(''), true);
  assert.notEqual(app.required('Name')('   '), true);
});

test('a failing action is reported and the menu keeps running', async () => {
  const q = quiet();
  try {
    const db = fakeDb([[/department/, new Error('connection lost')]]);
    const { prompt } = scripted({ action: 'View All Departments' }, { action: 'Exit' });
    await app.runMenu(db, prompt);
    assert.match(q.errors.join('\n'), /connection lost/);
  } finally {
    q.restore();
  }
});

test('an employee cannot be picked as their own manager', async () => {
  const q = quiet();
  try {
    const db = fakeDb([[/FROM employees/, EMPS]]);
    const { prompt, asked } = scripted({ employeeId: 2 }, { managerId: 1 });
    await app.updateEmployeeManager(db, prompt);
    assert.ok(!asked[1].choices.some((c) => c.value === 2));
  } finally {
    q.restore();
  }
});

test('managers list includes anyone who manages someone (not only top level)', async () => {
  const q = quiet();
  try {
    const db = fakeDb([[/FROM employees/, EMPS]]);
    const { prompt } = scripted({ managerId: 1 });
    await app.viewEmployeesByManager(db, prompt);
    assert.match(db.calls[0].sql, /SELECT manager_id FROM employees WHERE manager_id IS NOT NULL/);
  } finally {
    q.restore();
  }
});

test('empty lists do not open an empty prompt', async () => {
  const q = quiet();
  try {
    const db = fakeDb([]);
    const { prompt, asked } = scripted();
    await app.addRole(db, prompt);
    assert.equal(asked.length, 0);
  } finally {
    q.restore();
  }
});
