import { readFile, writeFile, copyFile, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

/** Managed data directory: content-addressed originals + avatars + chats + quarantine. */
export class Storage {
  readonly dataDir: string;
  readonly originalsDir: string;
  readonly avatarsDir: string;
  readonly quarantineDir: string;
  readonly chatsDir: string;

  private ready: Promise<void>;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.originalsDir = path.join(dataDir, 'originals');
    this.avatarsDir = path.join(dataDir, 'avatars');
    this.quarantineDir = path.join(dataDir, 'quarantine');
    this.chatsDir = path.join(dataDir, 'chats');
    this.ready = Promise.all(
      [this.originalsDir, this.avatarsDir, this.quarantineDir, this.chatsDir].map((dir) =>
        mkdir(dir, { recursive: true }),
      ),
    ).then(() => undefined);
  }

  /** Resolves once the directory layout exists. */
  ready_(): Promise<void> {
    return this.ready;
  }

  /** Stores original bytes content-addressed; idempotent. Returns the path. */
  async storeOriginal(fileHash: string, ext: 'png' | 'json', bytes: Buffer): Promise<string> {
    const dest = this.originalPath(fileHash, ext);
    await this.ready;
    try {
      await writeFile(dest, bytes, { flag: 'wx' });
    } catch (err) {
      // Already exists — fine for content-addressed storage.
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    return dest;
  }

  originalPath(fileHash: string, ext: 'png' | 'json'): string {
    return path.join(this.originalsDir, `${fileHash}.${ext}`);
  }

  /** The character's card PNG doubles as its avatar. */
  async storeAvatar(characterId: number, pngBytes: Buffer): Promise<string> {
    const dest = this.avatarPath(characterId);
    await this.ready;
    await writeFile(dest, pngBytes);
    return dest;
  }

  avatarPath(characterId: number): string {
    return path.join(this.avatarsDir, `${characterId}.png`);
  }

  async removeAvatar(characterId: number): Promise<void> {
    await rm(this.avatarPath(characterId), { force: true });
  }

  /** Persona avatars share the dir; prefix avoids character-id collisions. */
  personaAvatarPath(personaId: number): string {
    return path.join(this.avatarsDir, `persona-${personaId}.png`);
  }

  async storePersonaAvatar(personaId: number, pngBytes: Buffer): Promise<string> {
    const dest = this.personaAvatarPath(personaId);
    await this.ready;
    await writeFile(dest, pngBytes);
    return dest;
  }

  async removePersonaAvatar(personaId: number): Promise<void> {
    await rm(this.personaAvatarPath(personaId), { force: true });
  }

  /** Stored .jsonl path for an uploaded chat backup. */
  chatPath(chatId: number): string {
    return path.join(this.chatsDir, `${chatId}.jsonl`);
  }

  async storeChat(chatId: number, bytes: Buffer): Promise<string> {
    const dest = this.chatPath(chatId);
    await this.ready;
    await writeFile(dest, bytes);
    return dest;
  }

  async removeChat(chatId: number): Promise<void> {
    await rm(this.chatPath(chatId), { force: true });
  }

  /** Copies a malformed file into quarantine; returns the quarantine path. */
  async quarantine(sourcePath: string): Promise<string> {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = path.join(
      this.quarantineDir,
      `${ts}_${path.basename(sourcePath)}`,
    );
    await this.ready;
    await copyFile(sourcePath, dest);
    return dest;
  }
}