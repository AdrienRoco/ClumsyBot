/**
 * Easter eggs: message chains, rare reactions and the bot's status.
 * The "quoi" / "hein" replies are in index.js.
 */

const DiscordJS = require('discord.js');

const CHAIN_LENGTH = 3; // Different people sending the same message in a row before the bot joins in
const WATCHING_CHANCE = 1 / 500; // 👀 reaction, any day
const APRIL_FOOLS_CHANCE = 1 / 10; // 🐟 reaction, April 1st only
const STATUS_CHECK_INTERVAL = 60 * 1000; // ms
const DEFAULT_TIMEZONE = 'Europe/Paris';

// Dates follow TIMEZONE, not the machine's timezone (UTC in Docker)
function date_format(timeZone) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' });
}

let time_format;
try {
  time_format = date_format(process.env.TIMEZONE || DEFAULT_TIMEZONE);
} catch {
  console.error(`[Easter eggs] Unknown TIMEZONE "${process.env.TIMEZONE}", using ${DEFAULT_TIMEZONE}`);
  time_format = date_format(DEFAULT_TIMEZONE);
}

function local_time() {
  const parts = Object.fromEntries(time_format.formatToParts(new Date()).map(({ type, value }) => [type, Number(value)]));
  return { month: parts.month, day: parts.day, hour: parts.hour };
}

// Status

function status_text() {
  const { month, hour } = local_time();
  if (hour < 9) return 'you😴';
  if (month === 10) return 'you🎃';
  if (month === 12) return 'you🎄';
  return 'you👀';
}

let current_status = null;

function set_status(client) {
  current_status = status_text();
  client.user.setActivity(current_status, { type: DiscordJS.ActivityType.Watching });
}

// Sets the status now, then checks every minute whether it should change
exports.start_status = function (client) {
  set_status(client);
  setInterval(() => {
    try {
      if (status_text() !== current_status) set_status(client);
    } catch (e) {
      console.error('Error in status update:', e);
    }
  }, STATUS_CHECK_INTERVAL);
  // A new gateway session (when Discord refuses to resume the old one) starts without a status
  client.on(DiscordJS.Events.ShardReady, () => set_status(client));
};

// Reactions

// Errors (no Add Reactions permission, message already deleted) are ignored
exports.react = function (message) {
  if (Math.random() < WATCHING_CHANCE) message.react('👀').catch(() => {});
  if (Math.random() < APRIL_FOOLS_CHANCE) {
    const { month, day } = local_time();
    if (month === 4 && day === 1) message.react('🐟').catch(() => {});
  }
};

// Chains

const chains = new Map(); // Channel ID -> { text, authors: Set of user IDs }

// Counts the message in its channel's chain. Returns true when it's the CHAIN_LENGTH-th different
// person to send the same text in a row (once per chain). Case and extra spaces are ignored.
// Call it before any await, so messages are counted in the order they arrive.
exports.chain = function (message) {
  const text = message.content.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!text) {
    chains.delete(message.channelId);
    return false;
  }
  const chain = chains.get(message.channelId);
  if (!chain || chain.text !== text) {
    chains.set(message.channelId, { text, authors: new Set([message.author.id]) });
    return false;
  }
  if (chain.authors.has(message.author.id)) return false;
  chain.authors.add(message.author.id);
  return chain.authors.size === CHAIN_LENGTH;
};

// No pings: otherwise members could chain "@everyone" to make the bot ping everyone
exports.join_chain = async function (message) {
  try {
    await message.channel.send({ content: message.content, allowedMentions: { parse: [] } });
  } catch (e) {
    console.error('Error in chain:', e);
  }
};
