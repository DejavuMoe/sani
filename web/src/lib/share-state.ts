import { ApiError } from './api';

export type ShareField = 'main' | 'slug' | 'other';

export function canRetryUpload(error: unknown, sessionId?: string): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.code === 'network' || error.status >= 500 ||
    (!!sessionId && (error.code === 'upload_busy' || error.code === 'upload_incomplete'));
}

export type ShareState =
  | { kind: 'idle' }
  | { kind: 'submittingText' }
  | { kind: 'uploading'; progress: number; controller: AbortController }
  | { kind: 'failed'; field: ShareField; text: string; resumable: boolean };

export function isShareBusy(state: ShareState): boolean {
  return state.kind === 'submittingText' || state.kind === 'uploading';
}

export function shareError(state: ShareState): { field: ShareField; text: string } | null {
  return state.kind === 'failed' ? { field: state.field, text: state.text } : null;
}

export function isUploadResumable(state: ShareState): boolean {
  return state.kind === 'failed' && state.resumable;
}

export function startTextSubmit(state: ShareState): ShareState {
  if (isShareBusy(state)) return state;
  return { kind: 'submittingText' };
}

export function startFileUpload(
  state: ShareState,
  progress: number,
  controller: AbortController,
): ShareState {
  if (isShareBusy(state)) return state;
  return { kind: 'uploading', progress, controller };
}

export function updateUploadProgress(state: ShareState, progress: number): ShareState {
  if (state.kind !== 'uploading') return state;
  return { ...state, progress };
}

export function failShare(field: ShareField, text: string, resumable: boolean): ShareState {
  return { kind: 'failed', field, text, resumable };
}

export function clearShareError(state: ShareState, field?: ShareField): ShareState {
  if (state.kind !== 'failed') return state;
  if (field !== undefined && state.field !== field) return state;
  return { kind: 'idle' };
}

export function resetShareState(): ShareState {
  return { kind: 'idle' };
}
