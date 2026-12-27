import { z } from 'zod';
import { MessageType, maxImageBytes, maxTextLength, maxTtlMinutes, readBatchLimit, type NewMessage, type ReadReceiptBatch } from '@channel-reader/contracts';

export const positiveId = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(2147483647));
export const receiptBatch: z.ZodType<ReadReceiptBatch> = z.object({ messageIds: z.array(z.int().positive().max(2147483647)).min(1).max(readBatchLimit) });
const ttlMinutes = z.int().min(1).max(maxTtlMinutes);
export const messageDraft: z.ZodType<NewMessage> = z.discriminatedUnion('type', [
  z.object({ type: z.literal(MessageType.Text), content: z.string().max(maxTextLength).refine((s): boolean => !!s.trim()), ttlMinutes }),
  z.object({ type: z.literal(MessageType.Image), content: z.string().max(4 * Math.ceil(maxImageBytes / 3) + 32), ttlMinutes })
]);
