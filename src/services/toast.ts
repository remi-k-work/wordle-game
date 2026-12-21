// services, features, and other libraries
import { Context } from "effect";

// The toast options machines use; a plain sink keeps the UI runtime out of machine modules and lets tests observe notifications
export interface ToastMessage {
  readonly type?: "error";
  readonly title: string;
  readonly description: string;
}

export type ShowToast = (toast: ToastMessage) => void;

// The app's imperative toast sink, provided by the game instance layer
export class Toast extends Context.Service<Toast, { readonly showToast: ShowToast }>()("Toast") {}
