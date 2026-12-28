import { withDevToolsStub } from '@ngrx-toolkit/core';
import { patchState, type PartialStateUpdater, type WritableStateSource } from '@ngrx/signals';

export const environment = {
  storeWithDevTools: withDevToolsStub,
  updateState<State extends object>(store: WritableStateSource<State>, _action: string,
                                    change: Partial<NoInfer<State>> | PartialStateUpdater<NoInfer<State>>): void {
    patchState(store, change);
  },
};
