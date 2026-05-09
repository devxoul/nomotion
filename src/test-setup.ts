import { afterAll, beforeAll } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';

beforeAll(() => {
  GlobalRegistrator.register({
    settings: {
      handleDisabledFileLoadingAsSuccess: true,
      disableJavaScriptFileLoading: true,
    },
  });
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});
