/* Bundle entry. The host hands us React and we wire the plugin into the sidebar;
 * everything else is imported from the modules under this file. */

import { setReact, h } from './core/react.js'
import { installErrorHook, report } from './core/api.js'
import { KIND, TAB_ID } from './core/constants.js'
import { CELL, CH, CW, EXP, FILES, H, PAD, RANKS, W } from './game/geometry.js'
import { parsePlacement } from './game/position.js'
import { svgBoard } from './game/renderer.js'
import { THEMES } from './themes/index.js'
import { makeBoundary } from './ui/Boundary.js'
import Board from './ui/BoardPanel.js'

window.__ModuleLoader__.load({
  id: '@local/dsh-xiangqi',
  factory(require) {
    setReact(require('react'))
    installErrorHook()
    const Boundary = makeBoundary()

    // Stable component identity: the slot must not remount on every apply().
    function Tab() {
      return h(Boundary, null, h(Board))
    }

    // Diagnostics only: lets tools/harness.html render the real board without
    // mounting React. Not used by the plugin itself.
    try {
      window.__xqDebug = {
        svgBoard,
        THEMES,
        parsePlacement,
        geometry: { FILES, RANKS, CELL, PAD, W, H, EXP, CW, CH },
      }
    } catch {
      /* ignore */
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // The board lives only in the right sidebar; it is reached from the
        // 「开始」 page card. Registration is wrapped so a rejected registration
        // can never blank the sidebar's own guide page.
        ctx.inject(['sidebarRightTabs', 'sidebarRight', 'slots'], (sub) => {
          sub.effect(() => {
            try {
              return sub.sidebarRightTabs.register({
                id: TAB_ID,
                kind: KIND,
                title: () => '象棋',
                // Contract: `guide` is an ARRAY of boxes, each
                // { order, title(), description?() }; the functions are required.
                guide: [
                  {
                    order: 30,
                    title: () => '象棋',
                    description: () => '和引擎下一盘，悔棋免费',
                  },
                ],
                keepMounted: true,
              })
            } catch (error) {
              report({ phase: 'tab-register-error', message: String((error && error.message) || error) })
              return () => {}
            }
          })
          sub.effect(() => sub.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, Tab))

          report({ phase: 'tab-registered', kind: KIND })
        })
      },
    }
  },
})
