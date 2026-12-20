import { Show } from 'solid-js'
import { cloudState } from '../../lib/store/cloud.ts'
import { setAccountOpen } from '../../lib/store/index.ts'
import { localSquareEnabled, setSquareOpen, squareOpen } from '../../lib/store/square.ts'
import { IconGrid } from '../Icons.tsx'

/** 本机资源库使用工作台配对身份。 */
export function SquareEntry() {
  return (
    <Show when={localSquareEnabled() || cloudState()?.state !== 'unavailable'}>
      <li>
        <button
          class="nav-item"
          classList={{ active: squareOpen() }}
          type="button"
          onClick={() =>
            !localSquareEnabled() && cloudState()?.state === 'signed_out'
              ? setAccountOpen(true)
              : setSquareOpen(true)
          }
        >
          <IconGrid size={15} />
          创作广场
        </button>
      </li>
    </Show>
  )
}
