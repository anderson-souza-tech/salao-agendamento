import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const valid = {
  DATABASE_URL: 'mysql://u:p@127.0.0.1:3307/salao',
  APP_URL: 'http://localhost:3000',
  PAYMENTS_MODE: 'fake',
  MP_WEBHOOK_SECRET: 'segredo-local',
  MAIL_MODE: 'file',
};

describe('parseEnv', () => {
  it('accepts a complete configuration', () => {
    expect(parseEnv(valid)).toEqual(valid);
  });
  it('names the missing variable', () => {
    expect(() => parseEnv({ APP_URL: valid.APP_URL })).toThrow(/DATABASE_URL/);
  });
  it('rejects a database that is not MySQL', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: 'postgres://u:p@h/db' })).toThrow(/DATABASE_URL/);
  });
  it('never echoes the invalid value, which may hold a password', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: 'postgres://u:s3cret@h/db' })).toThrow(/^(?!.*s3cret)/s);
  });
  it.each(['https://salao.example', 'http://localhost.evil.example', 'http://10.0.0.5'])(
    'never allows simulated payments at %s',
    (APP_URL) => {
      expect(() => parseEnv({ ...valid, APP_URL })).toThrow(/PAYMENTS_MODE/);
    },
  );
  it('requires the token in real mode', () => {
    expect(() => parseEnv({ ...valid, PAYMENTS_MODE: 'mercadopago', MP_ACCESS_TOKEN: '' })).toThrow(/MP_ACCESS_TOKEN/);
  });
  it('refuses the example webhook secret in real mode', () => {
    const env = { ...valid, PAYMENTS_MODE: 'mercadopago', MP_ACCESS_TOKEN: 'x' };
    expect(() => parseEnv(env)).toThrow(/MP_WEBHOOK_SECRET/);
  });
  it('never writes e-mails to disk on a public address', () => {
    expect(() => parseEnv({ ...valid, APP_URL: 'https://salao.example' })).toThrow(/MAIL_MODE/);
  });
  it('requires server and sender to send real e-mails', () => {
    expect(() => parseEnv({ ...valid, MAIL_MODE: 'smtp' })).toThrow(/SMTP_URL, MAIL_FROM/);
  });
  it('treats empty optional variables as absent (SMTP_URL= in .env or compose)', () => {
    expect(parseEnv({ ...valid, SMTP_URL: '', MAIL_FROM: '', MP_ACCESS_TOKEN: '' })).toEqual(valid);
  });
  it('still requires the server when it is empty in smtp mode', () => {
    expect(() => parseEnv({ ...valid, MAIL_MODE: 'smtp', SMTP_URL: '', MAIL_FROM: 'a@b' })).toThrow(/SMTP_URL/);
  });
  it('requires a webhook secret', () => {
    expect(() => parseEnv({ ...valid, MP_WEBHOOK_SECRET: '' })).toThrow(/MP_WEBHOOK_SECRET/);
  });
});
