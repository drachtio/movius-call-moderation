const callModeration = require('./call-moderation');

module.exports = ({logger, makeService}) => {
  callModeration({logger, makeService});
  logger.info('Registered: /call-moderation');
};
