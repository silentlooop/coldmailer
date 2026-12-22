// Mirrors the bot's defaults in config.py.
export const config = {
  dailyLimit: Number(process.env.DAILY_LIMIT) || 15,
  followup1Days: Number(process.env.FOLLOWUP_1_DAYS ?? 4),
  followup2Days: Number(process.env.FOLLOWUP_2_DAYS ?? 5),
};
