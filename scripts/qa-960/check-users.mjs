import { sql, getCounts } from "./fixture-helper.mjs";

sql(`DELETE FROM users WHERE id IN ('96903a36-ac19-4663-a593-e1969f42a2c1', 'e80fd4c0-d831-41c5-9e2b-f217c3639f90');`);
console.log("Current counts:", getCounts());

