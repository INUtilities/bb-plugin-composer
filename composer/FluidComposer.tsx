import { experimental_useComposerRenderer as useComposerRenderer } from '@get-bb/plugin-sdk/app';
import type { Device } from '../lib/device';
import { CompactViewportOverrideProvider } from './components/ui/hooks/use-compact-viewport';
import { PromptBoxInternal } from './src/PromptBoxInternal';
import './src/composer.css';

// BB가 제공한 입력 도구를 Fluid 편집기에 연결한다.
export function FluidComposer({ device }: { device: Device }) {
  const renderer = useComposerRenderer();
  return <CompactViewportOverrideProvider isCompactViewport={device === 'phone'}>
    <PromptBoxInternal {...renderer.input} device={device} fluid={renderer.view.scope.kind !== 'queued-message'} />
  </CompactViewportOverrideProvider>;
}
