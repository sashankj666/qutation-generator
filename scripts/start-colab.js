process.env.DB_CLIENT = process.env.DB_CLIENT || 'sqlite';
process.env.PORT = process.env.PORT || '3000';

require('../server');
