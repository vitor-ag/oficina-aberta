export function up(pgm) {
  pgm.sql(`
    CREATE TABLE users (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      email text NOT NULL UNIQUE,
      password_hash text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE sessions (
      sid varchar PRIMARY KEY,
      sess json NOT NULL,
      expire timestamp(6) NOT NULL
    );

    CREATE INDEX sessions_expire_idx ON sessions (expire);

    ALTER TABLE payments ADD COLUMN user_id integer REFERENCES users (id);
  `);
}

export function down(pgm) {
  pgm.sql(`
    ALTER TABLE payments DROP COLUMN user_id;
    DROP TABLE sessions;
    DROP TABLE users;
  `);
}
