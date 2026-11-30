import path from 'node:path';
import { z } from 'zod';
import type { Db } from './db/connection.js';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATA_DIR: z.string().default('./data'),
  WATCH_CARDS_DIR: z.string().default('./watch/cards'),
  WATCH_LOREBOOKS_DIR: z.string().default('./watch/lorebooks'),
  /** Default periodic full-scan schedule for the cards folder. */
  SCAN_CRON_CARDS: z.string().default('*/5 * * * *'),
  /** Default periodic full-scan schedule for the lorebooks folder. */
  SCAN_CRON_LOREBOOKS: z.string().default('*/5 * * * *'),
  RENDER_HTML: z.string().optional(),
});

export interface Config {
  port: number;
  databaseUrl: string;
  dataDir: string;
  watchCardsDir: string;
  watchLorebooksDir: string;
  scanCronCards: string;
  scanCronLorebooks: string;
  renderHtml: boolean;
}

export function loadEnvConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  return {
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL,
    dataDir: path.resolve(parsed.DATA_DIR),
    watchCardsDir: path.resolve(parsed.WATCH_CARDS_DIR),
    watchLorebooksDir: path.resolve(parsed.WATCH_LOREBOOKS_DIR),
    scanCronCards: parsed.SCAN_CRON_CARDS,
    scanCronLorebooks: parsed.SCAN_CRON_LOREBOOKS,
    renderHtml: parsed.RENDER_HTML === 'true',
  };
}

/** Keys persisted in the settings table (override env on subsequent boots). */
const SETTING_KEYS = {
  watch_cards_dir: 'watchCardsDir',
  watch_lorebooks_dir: 'watchLorebooksDir',
  scan_cron_cards: 'scanCronCards',
  scan_cron_lorebooks: 'scanCronLorebooks',
  render_html: 'renderHtml',
} as const;

/**
 * Seeds the settings table from env on first boot, then returns the config
 * with any stored settings applied. Precedence: settings table > env > default.
 */
export async function applyStoredSettings(db: Db, envConfig: Config): Promise<Config> {
  const rows = (await db.db.select().from(db.schema.settings)) as {
    key: string;
    value: string;
  }[];

  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const seed = async (key: string, value: string) => {
    if (!stored.has(key)) {
      await db.db.insert(db.schema.settings).values({ key, value }).onConflictDoNothing();
      stored.set(key, value);
    }
  };
  await seed('watch_cards_dir', envConfig.watchCardsDir);
  await seed('watch_lorebooks_dir', envConfig.watchLorebooksDir);
  await seed('scan_cron_cards', envConfig.scanCronCards);
  await seed('scan_cron_lorebooks', envConfig.scanCronLorebooks);
  await seed('render_html', String(envConfig.renderHtml));

  const config = { ...envConfig };
  for (const [key, value] of stored) {
    const field = SETTING_KEYS[key as keyof typeof SETTING_KEYS];
    if (field === 'renderHtml') {
      config.renderHtml = value === 'true';
    } else if (field) {
      config[field] = value;
    }
  }
  return config;
}

export async function saveSetting(db: Db, key: string, value: string): Promise<void> {
  await db.db
    .insert(db.schema.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: db.schema.settings.key, set: { value } });
}