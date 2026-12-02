import { parseEnv } from './env';

export function register() {
  parseEnv(process.env);
}
