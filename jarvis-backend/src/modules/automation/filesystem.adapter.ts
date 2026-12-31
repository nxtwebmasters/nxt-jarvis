import fs from 'fs/promises';
import path from 'path';
import { AppError } from '../../common/errors/app-error';

const ALLOWED_ROOT = path.resolve(process.env.JARVIS_SANDBOX_DIR || process.cwd());
const BLOCKED_FILES = /(\.env|\.pem|\.key|id_rsa|credentials)/i;

export class SafeFilesystemAdapter {
  static resolveSafePath(relativePath: string): string {
    const resolved = path.resolve(ALLOWED_ROOT, relativePath);
    if (resolved !== ALLOWED_ROOT && !resolved.startsWith(ALLOWED_ROOT + path.sep)) {
      throw new AppError('FORBIDDEN_PATH', 'Path traversal outside allowed workspace is blocked.', 403);
    }
    if (BLOCKED_FILES.test(path.basename(resolved))) {
      throw new AppError('FORBIDDEN_FILE', 'Access to sensitive credential files is blocked.', 403);
    }
    return resolved;
  }

  static async listDirectory(relativePath = '.'): Promise<Array<{ name: string; isDirectory: boolean }>> {
    const target = this.resolveSafePath(relativePath);
    const entries = await fs.readdir(target, { withFileTypes: true });
    return entries
      .filter((e) => !BLOCKED_FILES.test(e.name))
      .map((e) => ({ name: e.name, isDirectory: e.isDirectory() }));
  }

  static async readTextFile(relativePath: string): Promise<string> {
    const target = this.resolveSafePath(relativePath);
    const stat = await fs.stat(target);
    if (stat.size > 512 * 1024) {
      throw new AppError('FILE_TOO_LARGE', 'File exceeds 512 KB automation read limit.', 400);
    }
    return fs.readFile(target, 'utf8');
  }
}
