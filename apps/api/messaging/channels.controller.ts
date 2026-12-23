import { BadRequestException, Body, Controller, Get, Header, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { Channel, CreatedMessage, Message, Snapshot } from '../../../libs/shared/contracts.js';
import { PostgresMessages } from './postgres-messages.js';
import { PublicationStatus, PublishMessage } from './publish-message.js';
import { receiptBatch } from './message-policy.js';

const positiveId = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().max(2147483647));
function id(raw: unknown): number {
  const result = positiveId.safeParse(raw);
  if (!result.success) throw new BadRequestException('Expected a positive integer ID');
  return result.data;
}

@Controller('api/channels')
export class ChannelsController {
  constructor(private readonly messagesStore: PostgresMessages, private readonly publish: PublishMessage) {}
  @Header('Cache-Control', 'no-store')
  @Get()
  channels(@Query('userId') user: string): Promise<Snapshot<Channel>> { return this.messagesStore.channels(id(user)); }
  @Header('Cache-Control', 'no-store')
  @Get(':channel/messages')
  messages(@Param('channel') channel: string, @Query('userId') user: string): Promise<Snapshot<Message>> {
    return this.messagesStore.messages(id(channel), id(user));
  }
  @Post(':channel/messages')
  async create(@Param('channel') channel: string, @Body() body: unknown): Promise<CreatedMessage> {
    const result = await this.publish.execute(id(channel), body);
    if (result.status === PublicationStatus.Invalid) throw new BadRequestException(result.reason);
    if (result.status === PublicationStatus.MissingChannel) throw new NotFoundException('Channel not found');
    return result.message;
  }

  @Post(':channel/reads')
  @HttpCode(204)
  async markRead(@Param('channel') channel: string, @Query('userId') user: string, @Body() body: unknown): Promise<void> {
    const batch = receiptBatch.safeParse(body);
    if (!batch.success) throw new BadRequestException('Expected 1 to 500 positive message IDs');
    await this.messagesStore.markRead(id(channel), id(user), batch.data.messageIds);
  }

}
