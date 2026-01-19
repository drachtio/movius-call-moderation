/**
 * In-memory allow/block list
 * Replace with Redis or database in production
 */

const lists = new Map();

const STATUS = {
  UNKNOWN: 'unknown',
  ALLOWED: 'allowed',
  BLOCKED: 'blocked'
};

function lookup(calledParty, caller) {
  return lists.get(calledParty)?.get(caller) || STATUS.UNKNOWN;
}

function addToAllowList(calledParty, caller) {
  if (!lists.has(calledParty)) {
    lists.set(calledParty, new Map());
  }
  lists.get(calledParty).set(caller, STATUS.ALLOWED);
}

function addToBlockList(calledParty, caller) {
  if (!lists.has(calledParty)) {
    lists.set(calledParty, new Map());
  }
  lists.get(calledParty).set(caller, STATUS.BLOCKED);
}

module.exports = {
  STATUS,
  lookup,
  addToAllowList,
  addToBlockList
};
