import { fetchFeatures } from '../../lib/api/remediation';
import { useQuery } from '../../lib/hooks';

/**
 * Whether One-click is on (the backend's REMEDIATION_ONE_CLICK_ENABLED):
 * true or false, undefined while asking. Everything One-click in the console
 * hides when it is off; the backend refuses One-click plans too.
 */
export function useOneClick() {
  return useQuery(() => fetchFeatures(), []).data?.oneClick;
}
