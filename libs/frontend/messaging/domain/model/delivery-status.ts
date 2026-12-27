export const DeliveryStatus = {
  Sent: 'sent',
  Rejected: 'rejected',
  Unconfirmed: 'unconfirmed',
} as const;

export type DeliveryStatus = (typeof DeliveryStatus)[keyof typeof DeliveryStatus];
