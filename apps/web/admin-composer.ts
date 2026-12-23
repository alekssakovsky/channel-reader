import {
  type InputSignal,
  type Signal,
  type WritableSignal,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MessagingApi } from './messaging-api';
import { firstValueFrom } from 'rxjs';
import {
  UiButton,
  UiButtonSize,
  UiInput,
} from '../../libs/frontend/ui-kit';
import {
  MessageType,
  maxTextLength,
  maxTtlMinutes,
  type Channel,
  type NewMessage,
} from '../../libs/shared/contracts';

import { ImagePicker } from './image-picker';

@Component({
  selector: 'reader-admin',
  imports: [UiButton, UiInput, ImagePicker],
  templateUrl: './admin-composer.html',
  styleUrl: './admin-composer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminComposer {
  protected readonly UiButtonSize: typeof UiButtonSize = UiButtonSize;
  private readonly api: MessagingApi = inject(MessagingApi);
  protected readonly picker: Signal<ImagePicker | undefined> =
    viewChild(ImagePicker);
  readonly channels: InputSignal<Channel[]> = input.required<Channel[]>();
  readonly channelError: InputSignal<boolean> = input(false);
  readonly channelsLoading: InputSignal<boolean> = input(false);
  protected readonly MessageType: typeof MessageType = MessageType;
  protected readonly messageType: WritableSignal<MessageType> =
    signal<MessageType>(MessageType.Text);
  protected readonly busy: WritableSignal<boolean> = signal(false);
  protected readonly error: WritableSignal<string> = signal('');
  protected readonly sent: WritableSignal<string> = signal('');
  protected readonly textLimit: number = maxTextLength;
  protected readonly ttlLimit: number = maxTtlMinutes;

  protected selectMessageType(value: string): void {
    if (value === MessageType.Text || value === MessageType.Image)
      this.messageType.set(value);
  }

  protected clearFeedback(): void {
    this.sent.set('');
    this.error.set('');
  }

  protected async submit(event: Event, form: HTMLFormElement): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    this.clearFeedback();
    const values = new FormData(form);
    const channel = this.channels().find(
      (c: Channel): boolean => c.id === Number(values.get('channel')),
    );
    if (!channel) {
      this.error.set('Select a channel.');
      return;
    }
    this.busy.set(true);
    try {
      const type = this.messageType();
      const content =
        type === MessageType.Image
          ? (this.picker()?.selected()?.data ?? '')
          : String(values.get('text') ?? '');
      if (!content.trim())
        throw new Error(
          type === MessageType.Image
            ? 'Choose an image to send.'
            : 'Enter a message.',
        );
      const draft: NewMessage = {
        type,
        content,
        ttlMinutes: Number(values.get('ttl')),
      };
      await firstValueFrom(this.api.publish(channel.id, draft));
      if (type === MessageType.Image) this.picker()?.reset();
      else (form.elements.namedItem('text') as HTMLTextAreaElement).value = '';
      this.sent.set(`Message sent to ${channel.name}.`);
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        const refused = error.status >= 400 && error.status < 500;
        this.error.set(
          refused
            ? 'The server rejected this message. Check the channel, content and lifetime.'
            : 'Send could not be confirmed. Check the channel before retrying.',
        );
      } else {
        this.error.set(
          error instanceof Error
            ? error.message
            : 'Could not send this message.',
        );
      }
    } finally {
      this.busy.set(false);
    }
  }
}
