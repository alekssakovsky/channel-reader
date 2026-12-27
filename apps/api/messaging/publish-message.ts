import { MessageType, type CreatedMessage, type NewMessage } from '../../../libs/shared/contracts.js';
import { messageDraft } from './message-policy.js';

interface MessageWriter {
  createMessage(channelId: number, draft: NewMessage): Promise<CreatedMessage | null>;
}

export interface ImageDecoder {
  canDecode(content: string): Promise<boolean>;
}

export const PublicationStatus = {
  Published: 'published',
  Invalid: 'invalid',
  MissingChannel: 'missing-channel',
} as const;

export type Publication =
  | { status: typeof PublicationStatus.Published; message: CreatedMessage }
  | { status: typeof PublicationStatus.Invalid; reason: string }
  | { status: typeof PublicationStatus.MissingChannel };

export class PublishMessage {
  constructor(
    private readonly writer: MessageWriter,
    private readonly images: ImageDecoder
  ) {}

  async execute(channelId: number, input: unknown): Promise<Publication> {
    const draft = messageDraft.safeParse(input);
    if (!draft.success) return { status: PublicationStatus.Invalid, reason: 'Invalid content or expiry' };
    if (draft.data.type === MessageType.Image && !await this.images.canDecode(draft.data.content)) {
      return { status: PublicationStatus.Invalid, reason: 'Image could not be decoded' };
    }
    const message = await this.writer.createMessage(channelId, draft.data);
    return message ? { status: PublicationStatus.Published, message } : { status: PublicationStatus.MissingChannel };
  }
}
