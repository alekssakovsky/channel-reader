import { Directive, TemplateRef, inject } from '@angular/core';

@Directive({ selector: 'ng-template[uiLayoutActions]' })
export class UiLayoutActions {
  readonly template: TemplateRef<unknown> = inject<TemplateRef<unknown>>(TemplateRef);
}
