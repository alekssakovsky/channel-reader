import {
  type WritableSignal,
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  UiIcon,
  UiIconButton,
  UiIconButtonColor,
  UiIconButtonSize,
  UiIconName,
} from '../../libs/frontend/ui-kit';

const themes = ['system', 'light', 'dark'] as const;
const accents = ['blue', 'green', 'purple'] as const;

type Theme = (typeof themes)[number];
type Accent = (typeof accents)[number];

@Component({
  selector: 'reader-appearance-controls',
  imports: [UiIcon, UiIconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './appearance-controls.scss',
  template: `
    <ui-icon-button
      [size]="UiIconButtonSize.Touch"
      [color]="UiIconButtonColor.Ghost"
      [ariaLabel]="colorLabel"
      [title]="colorLabel"
      (click)="cycleAccent()"
      ><ui-icon class="palette" [name]="UiIconName.Palette" [size]="20"
    /></ui-icon-button>
    <ui-icon-button
      [size]="UiIconButtonSize.Touch"
      [color]="UiIconButtonColor.Ghost"
      [ariaLabel]="themeLabel"
      [title]="themeLabel"
      (click)="cycleTheme()"
      ><ui-icon [name]="themeIcons[theme()]" [size]="20"
    /></ui-icon-button>
  `,
})
export class AppearanceControls {
  protected readonly UiIconButtonSize: typeof UiIconButtonSize = UiIconButtonSize;
  protected readonly UiIconName: typeof UiIconName = UiIconName;
  protected readonly UiIconButtonColor: typeof UiIconButtonColor =
    UiIconButtonColor;
  protected readonly themeIcons: Readonly<Record<Theme, UiIconName>> = {
    system: UiIconName.Monitor,
    light: UiIconName.Sun,
    dark: UiIconName.Moon,
  } as const;
  protected readonly theme: WritableSignal<Theme> = signal(
    this.readPreference('reader.theme', themes),
  );
  private readonly accent: WritableSignal<Accent> = signal(
    this.readPreference('reader.accent', accents),
  );
  private readonly root: HTMLElement = inject(DOCUMENT).documentElement;

  constructor() {
    effect((): void => {
      this.root.dataset['uiTheme'] = this.theme();
      this.root.dataset['uiAccent'] = this.accent();
      try {
        localStorage.setItem('reader.theme', this.theme());
        localStorage.setItem('reader.accent', this.accent());
      } catch {
        // The current page still uses the selected appearance when storage is disabled.
      }
    });
  }

  protected get colorLabel(): string {
    return `Color: ${this.accent()}. Switch to ${this.nextChoice(accents, this.accent())}`;
  }
  protected get themeLabel(): string {
    return `Theme: ${this.theme()}. Switch to ${this.nextChoice(themes, this.theme())}`;
  }
  protected cycleAccent(): void {
    this.accent.update((value: Accent): Accent => this.nextChoice(accents, value));
  }
  protected cycleTheme(): void {
    this.theme.update((value: Theme): Theme => this.nextChoice(themes, value));
  }

  private readPreference<T extends string>(key: string, choices: readonly [T, ...T[]]): T {
    try {
      const saved = localStorage.getItem(key);
      return choices.find((value: T): boolean => value === saved) ?? choices[0];
    } catch {
      return choices[0];
    }
  }

  private nextChoice<T>(choices: readonly [T, ...T[]], current: T): T {
    return choices[(choices.indexOf(current) + 1) % choices.length];
  }
}
