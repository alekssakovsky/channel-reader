import {
  type Signal,
  type WritableSignal,
  ChangeDetectionStrategy,
  Component,
  signal,
} from '@angular/core';
import {
  UiButton,
  UiButtonSize,
  UiButtonVariant,
  UiIcon,
  UiIconName,
} from '../../libs/frontend/ui-kit';
import { maxImageBytes } from '../../libs/shared/contracts';

interface SelectedImage {
  name: string;
  data: string;
}

@Component({
  selector: 'reader-image-picker',
  imports: [UiButton, UiIcon],
  templateUrl: './image-picker.html',
  styleUrl: './image-picker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImagePicker {
  protected readonly UiButtonSize: typeof UiButtonSize = UiButtonSize;
  protected readonly UiButtonVariant: typeof UiButtonVariant = UiButtonVariant;
  protected readonly UiIconName: typeof UiIconName = UiIconName;
  private readonly selectedState: WritableSignal<SelectedImage | null> =
    signal<SelectedImage | null>(null);
  readonly selected: Signal<SelectedImage | null> =
    this.selectedState.asReadonly();
  protected readonly error: WritableSignal<string> = signal('');
  protected readonly preparing: WritableSignal<boolean> = signal(false);
  private revision: number = 0;

  reset(): void {
    this.revision++;
    this.selectedState.set(null);
    this.error.set('');
    this.preparing.set(false);
  }

  protected async choose(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    this.reset();
    const revision = this.revision;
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
        this.selectedState.set({ name: file.name, data });
    } catch {
      if (revision === this.revision)
        this.error.set('This image could not be opened.');
    } finally {
      if (revision === this.revision) this.preparing.set(false);
    }
  }
}
