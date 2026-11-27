export function up(pgm) {
  pgm.sql(`
    CREATE TABLE workshops (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name text NOT NULL,
      description text NOT NULL,
      starts_at timestamptz NOT NULL,
      price_cents integer NOT NULL CHECK (price_cents > 0)
    );
  `);
}

export function down(pgm) {
  pgm.dropTable('workshops');
}