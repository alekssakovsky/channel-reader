import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import postgres, { type PendingQuery, type Row, type Sql } from 'postgres';
import type { Channel, CreatedMessage, Message, NewMessage, Snapshot } from '@channel-reader/contracts';
import type { InboxRepository, MessageWriter } from '../application/message-repository';

@Injectable()
export class PostgresMessages implements InboxRepository, MessageWriter, OnApplicationShutdown {
  private readonly sql: Sql = postgres(process.env.DATABASE_URL ??
    'postgres://reader:local_reader@127.0.0.1:55439/channel_reader', { connect_timeout: 3 });

  private messageFields(user: number): PendingQuery<Row[]> {
    return this.sql`m.id, m.type, m.content, m.created_at as "createdAt",
      m.expires_at as "expiresAt", not exists (
        select 1 from message_reads r where r.message_id = m.id and r.user_id = ${user}
      ) as unread`;
  }

  async hasChannel(id: number): Promise<boolean> {
    const [row] = await this.sql<{ present: boolean }[]>`select exists(select 1 from channels where id = ${id}) as present`;
    return row.present;
  }

  async channels(user: number): Promise<Snapshot<Channel>> {
    return this.sql.begin(async (sql): Promise<Snapshot<Channel>> => {
      const [{ now }] = await sql`select now() as now`;
      const items = await sql<Channel[]>`
        select c.id, c.name, row_to_json(latest) as latest,
               totals.unread, totals.next_expiry as "nextExpiry"
        from channels c
        left join lateral (
          select ${this.messageFields(user)}
          from messages m where m.channel_id = c.id and m.expires_at > now()
          order by m.created_at desc, m.id desc limit 1
        ) latest on true
        cross join lateral (
          select count(*) filter (where r.message_id is null)::int as unread,
                 min(m.expires_at) as next_expiry
          from messages m left join message_reads r on r.message_id = m.id and r.user_id = ${user}
          where m.channel_id = c.id and m.expires_at > now()
        ) totals
        order by c.id`;
      return { now: now.toISOString(), items };
    });
  }

  async messages(channel: number, user: number): Promise<Snapshot<Message>> {
    return this.sql.begin(async (sql): Promise<Snapshot<Message>> => {
      const [{ now }] = await sql`select now() as now`;
      const items = await sql<{ message: Message }[]>`
        select row_to_json(message) as message from (
          select ${this.messageFields(user)}
          from messages m
          where m.channel_id = ${channel} and m.expires_at > now()
        ) message
        order by message."createdAt", message.id`;
      return { now: now.toISOString(), items: items.map((row): Message => row.message) };
    });
  }

  async createMessage(channel: number, draft: NewMessage): Promise<CreatedMessage | null> {
    const [created] = await this.sql<CreatedMessage[]>`
      insert into messages (channel_id, type, content, expires_at)
      select id, ${draft.type}, ${draft.content}, now() + ${draft.ttlMinutes}::int * interval '1 minute'
      from channels where id = ${channel}
      returning id`;
    return created ?? null;
  }

  async markRead(channel: number, user: number, messageIds: number[]): Promise<void> {
    await this.sql`
      insert into message_reads (message_id, user_id)
      select m.id, ${user} from messages m
      where m.channel_id = ${channel} and m.id in ${this.sql(messageIds)} and m.expires_at > now()
      order by m.id
      on conflict (message_id, user_id) do nothing`;
  }

  async onApplicationShutdown(): Promise<void> { await this.sql.end({ timeout: 2 }); }
}
