import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  type WritableSignal,
} from '@angular/core';
import {
  FormField,
  FormRoot,
  form,
  hidden,
  max,
  maxLength,
  min,
  pattern,
  required,
  validate,
  type FieldState,
  type FieldTree,
  type TreeValidationResult,
  type ValidationResult,
} from '@angular/forms/signals';
import { UiButton, UiButtonSize, UiInput } from '@channel-reader/ui-kit';
import {
  MessageType,
  maxTextLength,
  maxTtlMinutes,
  type Channel,
} from '@channel-reader/contracts';
import { ImagePicker, type SelectedImage } from '@channel-reader/messaging/ui';
import { DeliveryStatus, MessagingFacade } from '@channel-reader/messaging/domain';

interface ComposeDraft {
  channelId: string;
  type: MessageType;
  text: string;
  image: SelectedImage | null;
  ttlMinutes: number | null;
}

@Component({
  selector: 'reader-admin',
  imports: [FormRoot, FormField, UiInput, UiButton, ImagePicker],
  templateUrl: './admin-composer.html',
  styleUrl: './admin-composer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminComposer {
  protected readonly messaging: MessagingFacade = inject(MessagingFacade);
  protected readonly MessageType: typeof MessageType = MessageType;
  protected readonly UiButtonSize: typeof UiButtonSize = UiButtonSize;
  protected readonly sent: WritableSignal<string> = signal('');
  protected readonly sendError: WritableSignal<string> = signal('');
  private readonly draft: WritableSignal<ComposeDraft> = signal<ComposeDraft>({
    channelId: '',
    type: MessageType.Text,
    text: '',
    image: null,
    ttlMinutes: 10,
  });

  protected readonly composeForm: FieldTree<ComposeDraft> = form(
    this.draft,
    (path): void => {
      required(path.channelId, { message: 'Select a channel.' });

      hidden(path.text, {
        when: ({ valueOf }): boolean => valueOf(path.type) !== MessageType.Text,
      });
      required(path.text, { message: 'Enter a message.' });
      pattern(path.text, /\S/, { message: 'Enter a message with more than whitespace.' });
      maxLength(path.text, maxTextLength, { message: 'The message is too long.' });

      hidden(path.image, {
        when: ({ valueOf }): boolean => valueOf(path.type) !== MessageType.Image,
      });
      required(path.image, { message: 'Choose an image.' });

      required(path.ttlMinutes, { message: 'Enter a lifetime.' });
      min(path.ttlMinutes, 1, { message: 'Use at least one minute.' });
      max(path.ttlMinutes, maxTtlMinutes, { message: 'The lifetime is too long.' });
      validate(path.ttlMinutes, ({ value }): ValidationResult => {
        const minutes = value();
        return minutes === null || Number.isInteger(minutes)
          ? null
          : { kind: 'integer', message: 'Use whole minutes.' };
      });
    },
    {
      submission: {
        action: (submittedForm): Promise<TreeValidationResult> => this.publish(submittedForm),
        onInvalid: (submittedForm): void => submittedForm().errorSummary().at(0)?.fieldTree().focusBoundControl(),
      },
    },
  );

  constructor() {
    // Preserve the operator's selection when polling replaces the options.
    effect((): void => {
      const channels = this.messaging.channels();
      this.draft.update((draft: ComposeDraft): ComposeDraft => {
        if (channels.some((channel: Channel): boolean => String(channel.id) === draft.channelId)) return draft;
        const channelId = String(channels[0]?.id ?? '');
        return channelId === draft.channelId ? draft : { ...draft, channelId };
      });
    });
  }

  protected clearFeedback(): void {
    this.sent.set('');
    this.sendError.set('');
  }

  protected visibleError(field: Pick<FieldState<unknown>, 'touched' | 'errors'>): string | undefined {
    return field.touched() ? field.errors().at(0)?.message : undefined;
  }

  private async publish(submittedForm: FieldTree<ComposeDraft>): Promise<TreeValidationResult> {
    this.clearFeedback();
    const draft = submittedForm().value();
    const channel = this.messaging.channels().find(
      (item: Channel): boolean => String(item.id) === draft.channelId,
    );
    if (!channel || draft.ttlMinutes === null) {
      return { kind: 'draft', message: 'Check the channel and lifetime.' };
    }

    const content = draft.type === MessageType.Image ? draft.image?.data ?? '' : draft.text;
    const status = await this.messaging.publish(channel.id, {
      type: draft.type,
      content,
      ttlMinutes: draft.ttlMinutes,
    });
    if (status !== DeliveryStatus.Sent) {
      this.sendError.set(status === DeliveryStatus.Rejected
        ? 'The server rejected this message. Check the channel, content and lifetime.'
        : 'Send could not be confirmed. Check the channel before retrying.');
      return;
    }
    submittedForm().reset({ ...submittedForm().value(), text: '', image: null });
    this.sent.set(`Message sent to ${channel.name}.`);
  }
}
