# Employee Tracker

[![CI](https://github.com/PHTMGatt/10-Employee-Tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/PHTMGatt/10-Employee-Tracker/actions/workflows/ci.yml)

A command-line employee database: view, add, update and delete departments, roles and people in PostgreSQL from a menu.

```
? What would you like to do? (Use arrow keys)
> View All Departments
  View All Roles
  View All Employees
  Add a Department
  Add a Role
  Add an Employee
  Update an Employee Role
```

Solo coursework project by Bryen Gatt, built with Node.js, Inquirer and `pg`. It runs in a terminal, so there is no live site.

## Run it

Needs Node.js 22 or newer and PostgreSQL.

1. Get the code:

   ```bash
   git clone https://github.com/PHTMGatt/10-Employee-Tracker.git
   cd 10-Employee-Tracker
   npm install
   ```

2. Create the database and sample data. **The first command drops any existing database named `minions_db`.**

   ```bash
   psql -U postgres -f Assets/schema.sql
   psql -U postgres -f Assets/seeds.sql
   ```

3. Copy `.env.example` to `.env` and fill in `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` and `PGDATABASE` (`minions_db`). Git ignores `.env`.

4. Start it:

   ```bash
   npm start
   ```

## What it does

- **View:** departments, roles and employees, plus employees by manager or by department, as tables.
- **Add:** departments, roles and employees. Names cannot be blank and salaries have to be numbers.
- **Update:** an employee's role or manager. Nobody can be picked as their own manager.
- **Delete:** departments, roles and employees. Deleting a department also deletes its roles and the people in them, so the menu counts them and asks first. The count is taken before you answer, so run one menu at a time: a person added from somewhere else while it waits would be deleted too.
- **Keep going:** if one action fails, it says why and returns to the menu.

## Database

| Table | Columns |
|---|---|
| `department` | `id`, `department_name` |
| `roles` | `id`, `title`, `salary`, `department_id` (references `department`) |
| `employees` | `id`, `first_name`, `last_name`, `role_id` (references `roles`), `manager_id` (references `employees`) |

Deleting a manager keeps their people and clears their `manager_id`.

## Test it

```bash
npm test
```

The tests drive the real menu code with a fake database and fake answers, so they need no PostgreSQL. That also means the SQL itself is not run by a test. GitHub Actions runs them on every pull request.

## How it is built

| File | Job |
|---|---|
| `index.js` | Connects to PostgreSQL and starts the menu |
| `app.js` | The menu and every action |
| `Assets/schema.sql`, `Assets/seeds.sql` | Tables and sample data |

Every value goes to the database as a parameter (`$1`, `$2`), never pasted into the SQL.

## What I learned

- Designing a small relational schema, with foreign keys, cascading deletes and a table that refers to itself.
- Writing joins for the reports.
- Passing the database and the prompts into each action, which is what made the menu testable.
