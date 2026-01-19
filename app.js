require('dotenv').config();
const {createServer} = require('http');
const {createEndpoint} = require('@jambonz/node-client-ws');
const {WS_PORT, LOGLEVEL} = require('./lib/config');
const server = createServer();
const makeService = createEndpoint({server});
const logger = require('pino')({level: LOGLEVEL});

require('./lib/routes')({logger, makeService});

server.listen(WS_PORT, () => {
  logger.info(`Call Moderation Service listening on port ${WS_PORT}`);
});
