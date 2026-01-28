/**
 * Call Moderation Service
 *
 * Call flow:
 * 1. Caller dials a moderated number
 * 2. Check allow/block list:
 *    - Allowed: connect directly
 *    - Blocked: reject call
 *    - Unknown: connect to secretary for screening
 * 3. Secretary talks to caller, then:
 *    - Press 1: approve (whitelist) and connect to destination
 *    - Press 2: reject (blacklist) and hang up
 */

const listStore = require('../db/list-store');
const {OUTBOUND_TRUNK, SECRETARY_NUMBER} = require('../config');

module.exports = ({logger, makeService}) => {
  const svc = makeService({path: '/call-moderation'});

  svc.on('session:new', (session) => {
    const {from, to, call_sid, direction} = session;

    session.locals = {
      logger: logger.child({call_sid}),
      caller: from,
      calledParty: to
    };

    const log = session.locals.logger;
    log.info({from, to, direction}, 'Incoming call');

    session
      .on('close', (code, reason) => log.info({code, reason}, 'Session closed'))
      .on('error', (err) => log.error({err}, 'Session error'));

    const status = listStore.lookup(to, from);
    log.info({status}, 'Caller status');

    if (status === listStore.STATUS.ALLOWED) {
      connectToCalledParty(session);
    } else if (status === listStore.STATUS.BLOCKED) {
      rejectCall(session);
    } else {
      screenCall(session);
    }
  });
};

/**
 * Connect caller directly to called party
 */
function connectToCalledParty(session) {
  const {logger, caller, calledParty} = session.locals;
  logger.info('Connecting to called party');

  session
    .on('/dial-action', (evt) => {
      logger.info({status: evt.dial_call_status}, 'Dial completed');
      session.hangup().reply();
    });

  session
    .say({text: 'Connecting your call now.'})
    .dial({
      callerId: caller,
      answerOnBridge: true,
      target: [{type: 'phone', number: calledParty, trunk: OUTBOUND_TRUNK}],
      actionHook: '/dial-action'
    })
    .send();
}

/**
 * Reject blocked caller
 */
function rejectCall(session) {
  const {logger} = session.locals;
  logger.info('Rejecting blocked caller');
  // Call isn't answered when blocked, decline it
  session.sip_decline({status: 403, reason:"Caller is blacklisted"}).send();
}

/**
 * Screen unknown caller via secretary
 */
function screenCall(session) {
  const {logger, caller} = session.locals;
  logger.info({secretary: SECRETARY_NUMBER}, 'Screening via secretary');

  session
    .on('/dtmf', onSecretaryDtmf.bind(null, session))
    .on('/dial-action', onSecretaryDialComplete.bind(null, session));

  session
    .say({text: 'Please hold while we connect you.'})
    .dial({
      callerId: caller,
      answerOnBridge: true,
      timeout: 60,
      dtmfCapture: ['1', '2'],
      dtmfHook: '/dtmf',
      target: [{type: 'phone', number: SECRETARY_NUMBER, trunk: OUTBOUND_TRUNK}],
      actionHook: '/dial-action'
    })
    .send();
}

/**
 * Handle secretary DTMF: 1=approve, 2=reject
 */
function onSecretaryDtmf(session, evt) {
  const {logger, caller, calledParty} = session.locals;
  const {dtmf} = evt;

  logger.info({dtmf}, 'Secretary decision');

  if (dtmf === '1') {
    logger.info('Approved - adding to allow list');
    listStore.addToAllowList(calledParty, caller);

    session.on('/dial-action', (evt) => {
      logger.info({status: evt.dial_call_status}, 'Dial completed');
      session.hangup().reply();
    });

    session.sendCommand('redirect', [
      {verb: 'say', text: 'Connecting you now.'},
      {
        verb: 'dial',
        callerId: caller,
        answerOnBridge: true,
        target: [{type: 'phone', number: calledParty, trunk: OUTBOUND_TRUNK}],
        actionHook: '/dial-action'
      }
    ]);
  } else if (dtmf === '2') {
    logger.info('Rejected - adding to block list');
    listStore.addToBlockList(calledParty, caller);

    session.sendCommand('redirect', [
      {verb: 'say', text: 'Your call has been declined.'},
      {verb: 'hangup'}
    ]);
  }
}

/**
 * Handle secretary dial completion
 */
function onSecretaryDialComplete(session, evt) {
  const {logger} = session.locals;
  const {dial_call_status} = evt;

  logger.info({status: dial_call_status}, 'Secretary dial completed');

  if (dial_call_status !== 'completed') {
    session
      .say({text: 'Unable to connect. Please try again later.'})
      .hangup()
      .reply();
  }
}
