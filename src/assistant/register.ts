import { requireOptionalNativeModule } from 'expo';
import { AppRegistry } from 'react-native';
import { loadLanguage } from '../i18n';
import { widgetActions } from '../widget/actions';
import { AssistantError, actions as assistantActions } from './actions';

/**
 * Runs the functions that the native module `modules/fling-assistant` offers to assistants such as
 * Gemini, and what the widget on the home screen needs (`modules/fling-widget`). This also happens while the app is
 * closed, so nothing here can rely on the UI or its session.
 */
const actions: Record<string, (params: unknown) => Promise<object>> = { ...assistantActions, ...widgetActions };

interface AssistantModule {
  complete(requestId: string, response: string): void;
}

const native = requireOptionalNativeModule<AssistantModule>('FlingAssistant');

interface Task {
  requestId: string;
  action: string;
  /** JSON */
  params: string;
}

async function run({ action, params }: Task): Promise<object> {
  try {
    if (!Object.hasOwn(actions, action)) throw new Error(`Unknown action: ${action}`);
    await loadLanguage();
    return { result: await actions[action](JSON.parse(params)) };
  } catch (error) {
    if (error instanceof AssistantError) return { error: { code: error.code, message: error.message } };
    console.warn('Assistant action failed', error);
    return { error: { code: 'unknown', message: 'Something went wrong in Pudding.' } };
  }
}

if (native) {
  AppRegistry.registerHeadlessTask('FlingAssistant', () => async (task: Task) => {
    native.complete(task.requestId, JSON.stringify(await run(task)));
  });
}
