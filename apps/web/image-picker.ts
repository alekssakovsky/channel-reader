import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  model,
  signal,
  type ModelSignal,
  type WritableSignal,
} from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';
import {
  UiButton,
  UiButtonSize,
  UiButtonVariant,
  UiIcon,
  UiIconName,
} from '../../libs/frontend/ui-kit';
import { maxImageBytes } from '../../libs/shared/contracts';

export interface SelectedImage {
  name: string;
  data: string;
}

@Component({
  selector: 'reader-image-picker',
  imports: [UiButton, UiIcon],
  templateUrl: './image-picker.html',
  styleUrl: './image-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImagePicker implements FormValueControl<SelectedImage | null> {
  protected readonly UiButtonSize: typeof UiButtonSize = UiButtonSize;
  protected readonly UiButtonVariant: typeof UiButtonVariant = UiButtonVariant;
  protected readonly UiIconName: typeof UiIconName = UiIconName;
  readonly value: ModelSignal<SelectedImage | null> = model<SelectedImage | null>(null);
  protected readonly error: WritableSignal<string> = signal('');
  protected readonly preparing: WritableSignal<boolean> = signal(false);
  private revision: number = 0;

  constructor() {
    inject(DestroyRef).onDestroy((): void => { this.revision++; });
  }

  protected async choose(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const revision = ++this.revision;
    this.value.set(null);
    this.error.set('');
    this.preparing.set(false);
    if (
      !file.size ||
      file.size > maxImageBytes ||
      !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(
        file.type,
      )
    ) {
      this.error.set('Choose a PNG, JPEG, WebP or GIF image up to 2 MiB.');
      return;
    }
    this.preparing.set(true);
    try {
      const data = await new Promise<string>((resolve, reject): void => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = (): void => resolve(String(reader.result));
        reader.readAsDataURL(file);
      });
      const thumbnail = new Image();
      thumbnail.src = data;
      await thumbnail.decode();
      if (revision === this.revision)
        this.value.set({ name: file.name, data });
    } catch {
      if (revision === this.revision)
        this.error.set('This image could not be opened.');
    } finally {
      if (revision === this.revision) this.preparing.set(false);
    }
  }
}
