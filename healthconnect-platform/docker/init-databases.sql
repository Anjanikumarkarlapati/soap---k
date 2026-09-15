-- One database per service: no service can read or modify another service's tables.
-- ponytail: single DB user for local/demo; give each service its own least-privilege user in production.
CREATE DATABASE auth_db;
CREATE DATABASE patient_db;
CREATE DATABASE practitioner_db;
CREATE DATABASE appointment_db;
CREATE DATABASE prescription_db;
