/**
 * Our Minions CLI Application
 *
 * View and manage departments, roles and employees in PostgreSQL.
 * The menu actions live in app.js; this file connects and starts them.
 */

require('dotenv').config({ quiet: true });
const inquirer = require('inquirer');
const { Client } = require('pg');
const logo = require('asciiart-logo');
const { runMenu } = require('./app');

const main = async () => {
  // pg reads PGHOST, PGPORT, PGUSER, PGPASSWORD and PGDATABASE from the
  // environment (loaded from .env above).
  const client = new Client();
  try {
    await client.connect();
  } catch (err) {
    console.error('Error connecting to the database:', err.message);
    process.exitCode = 1;
    return;
  }

  console.log(logo({ name: 'Our Minions' }).render());
  try {
    await runMenu(client, inquirer.prompt);
  } finally {
    await client.end();
  }
};

main();
