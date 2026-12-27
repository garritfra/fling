import { requireOptionalNativeModule } from 'expo';
import type { WidgetData } from './data';

interface WidgetModule {
  /** JSON of `WidgetData`, or an empty object if there is nothing to show. */
  show(data: string): void;
}

/** Missing in the browser and in builds from before the widget existed. */
const native = requireOptionalNativeModule<WidgetModule>('FlingWidget');

export const hasWidget = native !== null;

/** `null`: nobody is signed in. What the widget has stored is deleted. */
export function showInWidget(data: WidgetData | null): void {
  native?.show(JSON.stringify(data ?? {}));
}
