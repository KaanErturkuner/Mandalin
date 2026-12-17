import { createContext, useContext } from 'react';
import type { CancelToken, Progress } from './core/batch';
import type { OpenResult } from './core/openTool';
import type { OutputFile, PickedFile } from './model';
import type { CompositeFn } from './services/composite';

export interface AppApi {
  files: PickedFile[];
  addFiles: (files: PickedFile[]) => void;
  removeFile: (id: string) => void;
  clearFiles: () => void;
  back: () => void;
  dispatch: (result: OpenResult) => void;
  showResult: (files: OutputFile[]) => void;
  run: <T>(label: string, task: (report: (p: Progress) => void, token: CancelToken) => Promise<T>) => Promise<T | null>;
  composite: CompositeFn;
  replaceWithOutputs: (files: OutputFile[]) => void;
}

export const AppContext = createContext<AppApi | null>(null);

export function useApp(): AppApi {
  const value = useContext(AppContext);
  if (!value) throw new Error('Uygulama bağlamı yok');
  return value;
}
