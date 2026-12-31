import { useStore } from '@/store/store';
import { centerOf, type Center } from '@/shell/wideCenter';

/** What is wide in the center of the window right now (shell/wideCenter.ts). */
export function useCenter(): Center {
  return useStore(centerOf);
}
