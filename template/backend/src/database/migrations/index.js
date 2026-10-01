// Append migrations here when a requirement first defines persisted data.
// A migration is { id: 'unique-stable-id', up: async ({ run, get, all, exec }) => {} }
// or the simpler { id: 'unique-stable-id', statements: ['CREATE TABLE ...'] }.
// Both forms use one transactional runner and one migration history table.
module.exports = [];
