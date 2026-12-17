-- Creates the isolated test database alongside the primary development database
SELECT 'CREATE DATABASE lifeos_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lifeos_test')\gexec
