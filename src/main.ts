import './styles/main.css';
import { createAppController } from './app/controller';

function bootstrap(): void {
  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('uiRoot');
  if (!canvas || !uiRoot) {
    throw new Error('Missing #gameCanvas or #uiRoot mount nodes.');
  }
  const controller = createAppController(canvas, uiRoot);
  void controller.boot();
  window.addEventListener('beforeunload', () => controller.destroy(), { once: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
