-- One database per service: no service can read or modify another service's tables.
-- ponytail: single DB user for local/demo; give each service its own least-privilege user in production.
CREATE DATABASE IF NOT EXISTS auth_db;
CREATE DATABASE IF NOT EXISTS patient_db;
CREATE DATABASE IF NOT EXISTS practitioner_db;
CREATE DATABASE IF NOT EXISTS appointment_db;
CREATE DATABASE IF NOT EXISTS prescription_db;
GRANT ALL PRIVILEGES ON auth_db.* TO 'healthconnect'@'%';
GRANT ALL PRIVILEGES ON patient_db.* TO 'healthconnect'@'%';
GRANT ALL PRIVILEGES ON practitioner_db.* TO 'healthconnect'@'%';
GRANT ALL PRIVILEGES ON appointment_db.* TO 'healthconnect'@'%';
GRANT ALL PRIVILEGES ON prescription_db.* TO 'healthconnect'@'%';
FLUSH PRIVILEGES;
