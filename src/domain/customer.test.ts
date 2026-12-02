import { describe, expect, it } from 'vitest';
import { parseCustomer } from './customer';

const valid = { name: 'Maria da Silva', phone: '(11) 99999-0000', email: 'Maria@Example.com ', policy: 'on' };
const errors = (over: Record<string, unknown>) => {
  const result = parseCustomer({ ...valid, ...over });
  return result.ok ? {} : result.errors;
};

describe('parseCustomer', () => {
  it('normalizes name, phone and e-mail', () => {
    expect(parseCustomer({ ...valid, name: '  Maria   da Silva ' })).toEqual({
      ok: true,
      customer: { name: 'Maria da Silva', phone: '11999990000', email: 'maria@example.com' },
    });
  });
  it.each(['11999990000', '+55 11 99999-0000', '5511999990000', '11 9 9999 0000'])('accepts the phone %s', (phone) => {
    expect(errors({ phone })).toEqual({});
  });
  it.each(['', '99999-0000', '1133334444', '01999990000', '10999990000', '119999900001', 'abc'])(
    'refuses the phone "%s"',
    (phone) => {
      expect(errors({ phone })).toHaveProperty('phone');
    },
  );
  it.each(['', 'maria', 'maria@', 'a@b', `${'a'.repeat(250)}@x.com`])('refuses the e-mail "%s"', (email) => {
    expect(errors({ email })).toHaveProperty('email');
  });
  it.each(['', ' ', 'M', 'a'.repeat(101), 'Maria\nBcc: x@y.com'])('refuses the name "%s"', (name) => {
    expect(errors({ name })).toHaveProperty('name');
  });
  it('requires the policy to be accepted', () => {
    expect(errors({ policy: undefined })).toHaveProperty('policy');
  });
  it('reports every invalid field at once', () => {
    expect(Object.keys(errors({ name: '', phone: '', email: '', policy: '' })).sort()).toEqual(['email', 'name', 'phone', 'policy']);
  });
  it('refuses values that are not text, such as files', () => {
    expect(errors({ name: {}, phone: null })).toMatchObject({ name: expect.any(String), phone: expect.any(String) });
  });
});
