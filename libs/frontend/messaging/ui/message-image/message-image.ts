import {
  type InputSignal,
  type WritableSignal,
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
} from '@angular/core';

@Component({
  selector: 'reader-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './message-image.scss',
  template: `
    @if (unavailable()) {
      <p>Image unavailable</p>
    } @else {
      <img
        [src]="source()"
        alt="Channel image attachment"
        (error)="unavailable.set(true)"
      />
    }
  `,
})
export class MessageImage {
  readonly source: InputSignal<string> = input.required<string>();
  protected readonly unavailable: WritableSignal<boolean> = linkedSignal(
    (): boolean => !/^data:image\/[\w.+-]+;base64,/i.test(this.source()),
  );
}
