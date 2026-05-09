import { afterEach, beforeEach } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';

beforeEach(() => {
  GlobalRegistrator.register({
    settings: {
      handleDisabledFileLoadingAsSuccess: true,
      disableJavaScriptFileLoading: true,
    },
  });
});

afterEach(async () => {
  await GlobalRegistrator.unregister();
});
