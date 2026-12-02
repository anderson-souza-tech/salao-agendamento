import type { ServiceData } from '@/domain/adminForms';
import type { PrismaClient } from '@/generated/prisma/client';
import { isPrismaError } from './transaction';

export type SaveResult = { ok: true } | { ok: false; errors: string[] };

const failed = (message: string): SaveResult => ({ ok: false, errors: [message] });

/** Agendamentos existentes guardam o próprio preço e duração: não mudam aqui. */
export async function saveService(db: PrismaClient, id: number | null, data: ServiceData): Promise<SaveResult> {
  try {
    if (id === null) await db.service.create({ data });
    else await db.service.update({ where: { id }, data });
    return { ok: true };
  } catch (error) {
    if (isPrismaError(error, 'P2003')) return failed('Esta categoria não existe mais.');
    if (isPrismaError(error, 'P2025')) return failed('Este serviço não existe mais.');
    throw error;
  }
}

export async function saveCategory(db: PrismaClient, id: number | null, rawName: string): Promise<SaveResult> {
  const name = rawName.trim();
  if (name.length < 1 || name.length > 100) return failed('Informe o nome da categoria, com até 100 letras.');
  try {
    if (id === null) await db.category.create({ data: { name, position: await db.category.count() } });
    else await db.category.update({ where: { id }, data: { name } });
    return { ok: true };
  } catch (error) {
    if (isPrismaError(error, 'P2002')) return failed('Já existe uma categoria com este nome.');
    if (isPrismaError(error, 'P2025')) return failed('Esta categoria não existe mais.');
    throw error;
  }
}
