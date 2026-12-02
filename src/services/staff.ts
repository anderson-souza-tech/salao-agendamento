import type { Shift } from '@/domain/availability';
import type { PrismaClient } from '@/generated/prisma/client';
import type { SaveResult } from './catalog';
import { lockProfessionals } from './reserve';
import { inTransaction, isPrismaError } from './transaction';

export type ProfessionalData = { name: string; active: boolean; serviceIds: number[]; shifts: Shift[] };

/** Agendamentos existentes são preservados: só muda o que será oferecido daqui em diante. */
export async function saveProfessional(db: PrismaClient, id: number | null, data: ProfessionalData): Promise<SaveResult> {
  const { name, active, serviceIds, shifts } = data;
  try {
    await inTransaction(db, async (tx) => {
      if (id !== null) {
        await lockProfessionals(tx, [id]);
        await tx.shift.deleteMany({ where: { professionalId: id } });
        await tx.professionalService.deleteMany({ where: { professionalId: id } });
      }
      const fields = { name, active, shifts: { create: shifts }, services: { create: serviceIds.map((serviceId) => ({ serviceId })) } };
      if (id === null) await tx.professional.create({ data: fields });
      else await tx.professional.update({ where: { id }, data: fields });
    });
    return { ok: true };
  } catch (error) {
    if (isPrismaError(error, 'P2003')) return { ok: false, errors: ['Um dos serviços escolhidos não existe mais.'] };
    if (isPrismaError(error, 'P2025')) return { ok: false, errors: ['Este profissional não existe mais.'] };
    throw error;
  }
}
